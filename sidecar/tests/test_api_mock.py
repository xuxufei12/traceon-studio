import io
import json
import os
import subprocess
import sys
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

import pytest
import requests
from PIL import Image


@contextmanager
def service(root, mock=True):
    env = dict(
        os.environ,
        TRACEON_DATA_DIR=str(root),
        TRACEON_SESSION="pytest-local-session",
        PYTHONUTF8="1",
    )
    env.pop("TRACEON_DEV_MOCK", None)
    cmd = [sys.executable, "-u", str(Path(__file__).resolve().parents[1] / "server.py")]
    child = subprocess.Popen(
        cmd + (["--dev-mock"] if mock else []),
        stdout=subprocess.PIPE,
        env=env,
        text=True,
        encoding="utf8",
    )
    try:
        ready = child.stdout.readline().strip()
        assert ready.startswith("READY port=")
        base = "http://127.0.0.1:" + ready.split("=")[1]
        session = requests.Session()
        session.trust_env = False
        session.headers["Authorization"] = "Bearer pytest-local-session"
        yield base, session
    finally:
        child.terminate()
        child.wait(timeout=10)


def png():
    b = io.BytesIO()
    Image.new("RGBA", (48, 24), (1, 2, 3, 0)).save(b, "PNG")
    return b.getvalue()


def job(session, base, task, device="auto"):
    return session.post(
        base + "/generate",
        files={"image": ("test.png", png(), "image/png")},
        data={"config": json.dumps(dict(task_id=task, device=device))},
        stream=True,
        timeout=20,
    )


def messages(response):
    name = None
    for line in response.iter_lines(chunk_size=1):
        if line.startswith(b"event:"):
            name = line.decode().split(":", 1)[1].strip()
        if line.startswith(b"data:"):
            yield name, json.loads(line.split(b":", 1)[1])


def test_complete_cancel_busy_unload_and_auth(tmp_path):
    with service(tmp_path) as (base, s):
        assert s.get(base + "/health").json()["device"] == "mock"
        assert (
            s.get(base + "/health", headers={"Authorization": "wrong"}).status_code
            == 401
        )
        assert s.get(base + "/hardware").json()["cpu_cores"] >= 1
        assert s.post(base + "/settings", json={"idle_minutes": 5}).status_code == 200
        with job(s, base, str(uuid4())) as response:
            out = list(messages(response))
        assert dict(out)["meta"]["preprocess"]["pad_top"] == 512
        assert dict(out)["complete"]["raw_svg"].endswith("</svg>")
        assert sum(e == "token" for e, _ in out) > 20
        task = str(uuid4())
        with job(s, base, task) as response:
            for event, d in messages(response):
                if event == "token" and d["token_count"] == 5:
                    assert s.post(base + "/models/unload").status_code == 409
                    assert job(s, base, str(uuid4())).status_code == 409
                    assert s.post(base + f"/generate/{task}/cancel").status_code == 200
                if event == "cancelled":
                    assert d["partial_svg"].endswith("</svg>") and d["repaired"]
                    break
            else:
                pytest.fail("cancelled event missing")
        assert s.post(base + "/models/unload").json()["unloaded"]
        assert not s.get(base + "/health").json()["model_loaded"]


def test_production_never_enables_mock(tmp_path):
    with service(tmp_path, False) as (base, s):
        assert job(s, base, str(uuid4()), "mock").status_code == 422
        assert (
            dict(messages(job(s, base, str(uuid4()))))["error"]["code"]
            == "MODEL_NOT_FOUND"
        )


def test_video_transcode_preserves_long_odd_size_animation(tmp_path):
    import imageio_ffmpeg

    src = tmp_path / "odd.webm"
    subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-v",
            "error",
            "-nostdin",
            "-f",
            "lavfi",
            "-i",
            "testsrc=size=65x49:rate=10",
            "-t",
            "17",
            "-c:v",
            "libvpx-vp9",
            "-pix_fmt",
            "yuv444p",
            str(src),
        ],
        check=True,
        timeout=30,
    )
    files = {"video": ("odd.webm", src.read_bytes(), "video/webm")}
    with service(tmp_path) as (base, session):
        for limit, expected in [(20, 17), (5, 5)]:
            response = session.post(
                base + "/exports/video/mp4",
                files=files,
                data={"max_duration": limit},
                timeout=30,
            )
            response.raise_for_status()
            out = tmp_path / f"{limit}.mp4"
            out.write_bytes(response.content)
            frames = imageio_ffmpeg.read_frames(str(out))
            try:
                meta = next(frames)
                assert (
                    meta["size"] == (66, 50) and abs(meta["duration"] - expected) < 0.15
                )
                assert sum(1 for _ in frames) == expected * 30
            finally:
                frames.close()
        assert (
            session.post(
                base + "/exports/video/mp4", files=files, data={"max_duration": 31}
            ).status_code
            == 422
        )


def test_medium_vram_generation_retries_to_cpu(tmp_path, monkeypatch):
    import asyncio

    import httpx
    import server

    attempts = []

    def load(self, path, device, precision, hybrid):
        attempts.append((device, precision, hybrid))
        if device == "cuda":
            raise MemoryError("simulated CUDA out of memory")
        self.loaded = True

    monkeypatch.setattr(server, "select_mode", lambda *_: ("cuda", "int8"))
    monkeypatch.setattr(server.ModelManager, "inspect", lambda *_: [])
    monkeypatch.setattr(server.LocalHFEngine, "load", load)
    monkeypatch.setattr(
        server.LocalHFEngine,
        "stream_generate",
        lambda *_: iter([("<svg><g/></svg>", 4)]),
    )

    async def generate():
        app = server.create_app(tmp_path, "test")
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1"
            ) as client,
        ):
            return await client.post(
                "/generate",
                headers={"Authorization": "Bearer test"},
                files={"image": ("x.png", png(), "image/png")},
                data={
                    "config": json.dumps(
                        {"task_id": str(uuid4()), "max_new_tokens": 4096}
                    )
                },
            )

    response = asyncio.run(generate())
    response.raise_for_status()
    assert "event: complete" in response.text and "event: error" not in response.text
    assert attempts == [
        ("cuda", "int8", False),
        ("cuda", "int4", False),
        ("cuda", "int4", True),
        ("cpu", "bf16", False),
    ]
