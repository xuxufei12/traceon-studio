import io
import json
import os
import subprocess
import sys
from pathlib import Path
from uuid import uuid4
from contextlib import contextmanager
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
