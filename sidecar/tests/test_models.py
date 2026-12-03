import hashlib
from model_manager import ModelManager
import model_manager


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
