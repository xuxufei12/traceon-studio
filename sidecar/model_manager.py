import hashlib
import json
import re
import shutil
import struct
import threading
import time
from pathlib import Path

import requests
from engines.unlimited_svg_patch import NEW

MANIFEST = json.loads(
    Path(__file__).with_name("weights-manifest.json").read_text("utf-8-sig")
)
FILES = MANIFEST["files"]
MODEL = "baidu/Unlimited-SVG"
HF = f"https://huggingface.co/{MODEL}/resolve/{MANIFEST['revision']}"
MS = f"https://modelscope.cn/models/{MODEL}/resolve/master"
PATCH_FILE = "modeling_unlimitedsvg.py"


def digest(file, entry, cancel=None):
    if entry["sha256"]:
        h = hashlib.sha256()
    else:
        h = hashlib.sha1(f"blob {entry['size']}\0".encode())
    with file.open("rb") as src:
        while block := src.read(4 * 1024**2):
            if cancel and cancel.is_set():
                raise InterruptedError("下载已暂停")
            h.update(block)
    return h.hexdigest()


def matches(file, entry, deep=True, cancel=None):
    if not file.is_file():
        return False
    if entry["name"].endswith((".py", ".json")):
        if cancel and cancel.is_set():
            raise InterruptedError("下载已暂停")
        if file.stat().st_size > 2 * entry["size"] + len(NEW):
            return False
        data = file.read_bytes().replace(b"\r\n", b"\n")
        if entry["name"] == PATCH_FILE:
            data = data.replace(
                NEW.encode(), b"images_seq_mask[idx].unsqueeze(-1).cuda()"
            )
        if len(data) != entry["size"]:
            return False
        if entry["sha256"]:
            return hashlib.sha256(data).hexdigest() == entry["sha256"]
        return (
            hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
            == entry["git"]
        )
    if file.stat().st_size != entry["size"]:
        return False
    return not deep or digest(file, entry, cancel) == (entry["sha256"] or entry["git"])


def validate_shard(path):
    with path.open("rb") as f:
        prefix = f.read(8)
        if len(prefix) != 8:
            return False
        (length,) = struct.unpack("<Q", prefix)
        if not 1 < length < 64 * 1024**2:
            return False
        try:
            header = json.loads(f.read(length))
            end = max(
                v["data_offsets"][1] for k, v in header.items() if k != "__metadata__"
            )
            return 8 + length + end == path.stat().st_size
        except (ValueError, TypeError, KeyError, IndexError):
            return False


class ModelManager:
    def __init__(self, root):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.default = self.root / "models" / "baidu--Unlimited-SVG"
        self.settings = self.root / "settings.json"
        self.config = (
            json.loads(self.settings.read_text("utf-8"))
            if self.settings.is_file()
            else {}
        )
        self.path = Path(self.config.get("model_path", self.default))
        self.cancel = threading.Event()
        self.lock = threading.Lock()
        self.progress = {"active": False, "done": False}

    def save(self, **values):
        with self.lock:
            config = {**self.config, **values}
            tmp = self.settings.with_suffix(".tmp")
            tmp.write_text(json.dumps(config, ensure_ascii=False), "utf-8")
            tmp.replace(self.settings)
            self.config = config

    def inspect(self, path, deep=False):
        # The model uses executable custom modules. Verify them even in a fast status check.
        invalid = []
        for f in FILES:
            file = path / f["name"]
            if f["name"] == "LICENSE" or (
                f["name"] in ("configuration.json", "processor_config.json")
                and not file.exists()
            ):
                continue
            if not matches(file, f, deep or file.suffix in (".py", ".json")):
                invalid.append(f["name"])
            elif file.suffix == ".safetensors" and not validate_shard(file):
                invalid.append(f["name"])
        return invalid

    def bind(self, path, deep=True):
        path = Path(path).expanduser().resolve()
        missing = self.inspect(path, deep)
        if missing:
            raise ValueError("模型文件缺失或校验不匹配：" + "、".join(missing))
        self.save(model_path=str(path))
        self.path = path
        self.clear_quant_cache()
        return self.status()

    def quant_caches(self):
        cache = self.root / "cache"
        if not cache.is_dir() or cache.resolve().parent != self.root.resolve():
            return
        for folder in cache.glob("quant-*"):
            if (
                not re.fullmatch(r"quant-[0-9a-f]{16}", folder.name)
                or not folder.is_dir()
            ):
                continue
            resolved = folder.resolve()
            if (
                folder.is_symlink()
                or folder.is_junction()
                or resolved.parent != cache.resolve()
                or self.path.resolve().is_relative_to(resolved)
            ):
                continue
            # V1 created only flat caches. Leave unrecognized user data and links alone.
            try:
                files = list(folder.iterdir())
                if all(
                    p.is_file()
                    and not p.is_symlink()
                    and (
                        p.suffix in (".json", ".py", ".part")
                        or p.name == "model.safetensors"
                    )
                    for p in files
                ):
                    size = sum(p.stat().st_size for p in files)
                else:
                    continue
            except FileNotFoundError:
                continue  # A concurrent cache cleanup has already removed it.
            yield folder, size

    def clear_quant_cache(self, *, strict=False):
        freed = 0
        for folder, size in list(self.quant_caches()):
            try:
                shutil.rmtree(folder)
                freed += size
            except FileNotFoundError:
                continue
            except OSError:
                if strict:
                    raise
        return freed

    def status(self):
        missing = self.inspect(self.path)
        used = sum(
            (self.path / f["name"]).stat().st_size
            for f in FILES
            if (self.path / f["name"]).is_file()
        )
        return dict(
            ready=not missing,
            path=str(self.path),
            default_path=str(self.default),
            size_bytes=used,
            missing_files=missing,
            cache_dir=str(self.root / "cache"),
            quant_cache_bytes=sum(size for _, size in self.quant_caches()),
            download=self.progress,
        )

    def migrate(self, target):
        path = Path(target).expanduser().resolve()
        if self.inspect(self.path):
            raise ValueError("请先导入或下载完整模型。")
        if path != self.path:
            path.mkdir(parents=True, exist_ok=True)
            for f in FILES:
                name = f["name"]
                src, dst = self.path / name, path / name
                if not src.is_file() or matches(dst, f):
                    continue
                if dst.exists():
                    raise ValueError(f"目标目录含同名文件 {name}，请选择空目录。")
                tmp = dst.with_name(dst.name + ".traceon-copy")
                shutil.copyfile(src, tmp)
                tmp.replace(dst)
        return self.bind(path)

    def receive(self, url, headers, part, entry):
        expected = entry["size"]
        for attempt in range(6):
            if self.cancel.is_set():
                raise InterruptedError("下载已暂停")
            offset = part.stat().st_size if part.exists() else 0
            if offset >= expected and part.exists():
                if matches(part, entry, cancel=self.cancel):
                    return
                part.unlink()
                offset = 0
            request_headers = dict(headers)
            if offset:
                request_headers["Range"] = f"bytes={offset}-"
            try:
                with requests.get(
                    url, headers=request_headers, stream=True, timeout=(12, 35)
                ) as resp:
                    if resp.status_code == 416:
                        if part.is_file() and matches(part, entry, cancel=self.cancel):
                            return
                        part.unlink(missing_ok=True)
                        raise requests.ConnectionError(
                            "服务器拒绝断点，重新获取完整文件。"
                        )
                    resp.raise_for_status()
                    if resp.status_code == 206:
                        span = re.fullmatch(
                            r"bytes (\d+)-(\d+)/(\d+)",
                            resp.headers.get("Content-Range", ""),
                        )
                        if (
                            not span
                            or int(span[1]) != offset
                            or not offset <= int(span[2]) < expected
                            or int(span[3]) != expected
                        ):
                            part.unlink(missing_ok=True)
                            raise requests.ConnectionError("服务器返回了不一致的断点。")
                    else:
                        offset = 0
                    with part.open("ab" if offset else "wb") as dest:
                        for block in resp.iter_content(1024**2):
                            if self.cancel.is_set():
                                raise InterruptedError("下载已暂停")
                            if offset + len(block) > expected:
                                raise ValueError("服务器返回的文件大于模型清单记录。")
                            dest.write(block)
                            offset += len(block)
                            yield offset, len(block)
                if offset == expected and matches(part, entry, cancel=self.cancel):
                    return
                raise requests.ConnectionError("下载不完整或校验失败。")
            except requests.RequestException as exc:
                code = exc.response.status_code if exc.response is not None else None
                if code is not None and code not in (408, 425, 429) and code < 500:
                    raise
                if attempt == 5:
                    raise ValueError(
                        f"{entry['name']} 自动重试 5 次后仍未完成，可继续断点下载。"
                    ) from exc
                if self.cancel.wait(2**attempt):
                    raise InterruptedError("下载已暂停") from exc

    def download(self, source, target, token=""):
        path = Path(target or self.default).expanduser().resolve()
        path.mkdir(parents=True, exist_ok=True)
        total = sum(f["size"] for f in FILES)
        done, received = 0, 0
        start = last = time.monotonic()

        def report(name, size, complete=False):
            self.progress = dict(
                file=name,
                downloaded_bytes=size,
                total_bytes=total,
                speed_bps=round(received / max(0.01, time.monotonic() - start)),
                percent=round(100 * size / total, 2),
                done=complete,
                active=not complete,
            )
            return self.progress.copy()

        try:
            for entry in FILES:
                if self.cancel.is_set():
                    raise InterruptedError("下载已暂停")
                name, expected = entry["name"], entry["size"]
                dst = path / name
                if matches(dst, entry, cancel=self.cancel):
                    done += expected
                    yield report(name, done)
                    continue
                if dst.exists():
                    raise ValueError(
                        f"{name} 已存在且校验失败，请选择空目录或移走该文件。"
                    )
                part = path / (name + ".part")
                headers = {"Accept-Encoding": "identity"}
                if token and source == "huggingface":
                    headers["Authorization"] = "Bearer " + token
                url = (HF if source == "huggingface" else MS) + "/" + name
                yield report(name, done)
                for offset, count in self.receive(url, headers, part, entry):
                    received += count
                    now = time.monotonic()
                    if now - last >= 0.2:
                        yield report(name, done + offset)
                        last = now
                part.replace(dst)
                done += expected
            self.bind(path, deep=False)
            yield report("", total, True)
        finally:
            self.progress = {**self.progress, "active": False}
