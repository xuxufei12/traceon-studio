import hashlib
from model_manager import ModelManager
import model_manager
import pytest
import requests


def manifest_entry(name, raw, sha256=True):
    return dict(
        name=name,
        size=len(raw),
        sha256=hashlib.sha256(raw).hexdigest() if sha256 else None,
        git=hashlib.sha1(f"blob {len(raw)}\0".encode() + raw).hexdigest(),
    )


@pytest.mark.parametrize(
    "name,sha256",
    [
        ("config.json", True),
        ("configuration_local.py", False),
        (model_manager.PATCH_FILE, False),
    ],
)
def test_import_crlf_with_canonical_hash(tmp_path, monkeypatch, name, sha256):
    canonical = (
        b'{"version": 1}\n'
        if name.endswith(".json")
        else b"x = images_seq_mask[idx].unsqueeze(-1).cuda()\n"
    )
    entry = manifest_entry(name, canonical, sha256)
    monkeypatch.setattr(model_manager, "FILES", [entry])
    path = tmp_path / "model"
    path.mkdir()
    data = canonical.replace(b"\n", b"\r\n")
    if name == model_manager.PATCH_FILE:
        data = data.replace(
            b"images_seq_mask[idx].unsqueeze(-1).cuda()", model_manager.NEW.encode()
        )
    file = path / name
    file.write_bytes(data)
    manager = ModelManager(tmp_path)
    assert manager.bind(path)["ready"] and file.read_bytes() == data
    file.write_bytes(b"!" + data[1:])
    with pytest.raises(ValueError, match=name):
        manager.bind(path)


def test_binary_digest_does_not_normalize_line_endings(tmp_path):
    p = tmp_path / "weights.part"
    p.write_bytes(b"x\r\n")
    assert not model_manager.matches(p, manifest_entry("model.safetensors", b"x\n"))


@pytest.mark.parametrize("initial_status", [200, 416, 206])
def test_network_recovery(tmp_path, monkeypatch, initial_status):
    raw = b"abcdefghij"
    entry = manifest_entry("model.safetensors", raw)
    manager = ModelManager(tmp_path)
    part = tmp_path / "weights.part"
    if initial_status != 200:
        part.write_bytes(raw[:3])
    calls, waits = [], []

    class Response:
        def __init__(self, status, span, chunks):
            self.status_code, self.headers, self.chunks = (
                status,
                {"Content-Range": span},
                chunks,
            )

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def raise_for_status(self):
            return None

        def iter_content(self, _):
            for item in self.chunks:
                if isinstance(item, Exception):
                    raise item
                yield item

    def get(url, headers, **kwargs):
        calls.append(headers.get("Range"))
        if len(calls) == 1:
            return Response(
                initial_status,
                "bytes 5-9/10",
                [raw[:3], requests.ConnectionError("disconnected")],
            )
        if initial_status == 200:
            return Response(206, "bytes 3-9/10", [raw[3:]])
        return Response(200, "", [raw])

    monkeypatch.setattr(model_manager.requests, "get", get)
    monkeypatch.setattr(manager.cancel, "wait", waits.append)
    list(manager.receive("https://test.invalid", {}, part, entry))
    assert part.read_bytes() == raw and waits == [1]
    assert calls == (
        [None, "bytes=3-"] if initial_status == 200 else ["bytes=3-", None]
    )
    # A complete local part (e.g. after reconnecting at EOF) needs no new request.
    list(manager.receive("https://test.invalid", {}, part, entry))
    assert len(calls) == 2


def test_retry_budget_and_cancel(tmp_path, monkeypatch):
    m = ModelManager(tmp_path)
    calls, waits = [], []

    def fail(*args, **kwargs):
        calls.append(1)
        raise requests.Timeout("test")

    monkeypatch.setattr(model_manager.requests, "get", fail)
    monkeypatch.setattr(m.cancel, "wait", waits.append)

    def run():
        list(
            m.receive(
                "https://test.invalid",
                {},
                tmp_path / "part",
                manifest_entry("weights", b"1"),
            )
        )

    with pytest.raises(ValueError, match="5"):
        run()
    assert len(calls) == 6 and waits == [1, 2, 4, 8, 16]
    monkeypatch.setattr(m.cancel, "wait", lambda _: True)
    with pytest.raises(InterruptedError):
        run()


def test_only_known_inactive_quantization_caches_removed(tmp_path):
    m = ModelManager(tmp_path)
    cache = tmp_path / "cache"
    folders = [cache / f"quant-{n:016x}" for n in range(3)]
    for folder in folders:
        folder.mkdir(parents=True)
        (folder / "model.safetensors").write_bytes(b"12345")
    m.path = folders[1]
    (folders[2] / "notes.txt").write_text("keep")
    assert m.status()["quant_cache_bytes"] == 5
    assert m.clear_quant_cache(strict=True) == 5
    assert not folders[0].exists() and folders[1].exists() and folders[2].exists()


def test_resume_atomic_and_no_credentials_on_modelscope(tmp_path, monkeypatch):
    content = b"hello world"
    entry = dict(
        name="LICENSE",
        size=len(content),
        sha256=hashlib.sha256(content).hexdigest(),
        git="",
    )
    monkeypatch.setattr(model_manager, "FILES", [entry])
    m = ModelManager(tmp_path)
    m.default.mkdir(parents=True)
    (m.default / "LICENSE.part").write_bytes(content[:6])

    class Response:
        status_code = 206
        headers = {"Content-Range": "bytes 6-10/11"}

        def __enter__(self):
            return self

        def __exit__(self, *_):
            pass

        def raise_for_status(self):
            pass

        def iter_content(self, *_):
            yield content[6:]

    def get(url, headers, **kwargs):
        assert "modelscope.cn" in url
        assert headers["Range"] == "bytes=6-" and "Authorization" not in headers
        return Response()

    monkeypatch.setattr(model_manager.requests, "get", get)
    assert list(m.download("modelscope", None, "private"))[-1]["done"]
    assert (m.default / "LICENSE").read_bytes() == content
    assert not (m.default / "LICENSE.part").exists()
    assert ModelManager(tmp_path).path == m.default


def test_incomplete_import_does_not_bind(tmp_path):
    import pytest

    m = ModelManager(tmp_path)
    with pytest.raises(ValueError):
        m.bind(tmp_path)
    assert m.path == m.default and not m.status()["ready"]
