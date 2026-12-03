"""Stage only the runtime source and an official, platform-specific uv binary."""

import argparse
import hashlib
import io
import json
import os
import platform
import shutil
import sys
import tarfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "apps/desktop/src-tauri/resources"
VERSION = "0.13.12"


def prepare(local=None):
    DEST.mkdir(parents=True, exist_ok=True)
    for file in (ROOT / "sidecar").rglob("*"):
        rel = file.relative_to(ROOT / "sidecar")
        if (
            file.is_file()
            and not any(
                p.startswith(".") or p in ("tests", "__pycache__") for p in rel.parts
            )
            and file.suffix in (".py", ".txt", ".json")
        ):
            target = DEST / "sidecar" / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(file, target)
    target = DEST / ("uv.exe" if os.name == "nt" else "uv")
    if local:
        shutil.copy2(local, target)
    else:
        arch = (
            "aarch64"
            if platform.machine().lower() in ("arm64", "aarch64")
            else "x86_64"
        )
        triple = arch + ("-pc-windows-msvc" if os.name == "nt" else "-apple-darwin")
        name = "uv-" + triple + (".zip" if os.name == "nt" else ".tar.gz")
        release = json.load(
            urllib.request.urlopen(
                "https://api.github.com/repos/astral-sh/uv/releases/tags/" + VERSION
            )
        )
        asset = next(x for x in release["assets"] if x["name"] == name)
        data = urllib.request.urlopen(asset["browser_download_url"]).read()
        if "sha256:" + hashlib.sha256(data).hexdigest() != asset["digest"]:
            sys.exit("uv checksum mismatch")
        if os.name == "nt":
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                target.write_bytes(
                    z.read(next(n for n in z.namelist() if Path(n).name == "uv.exe"))
                )
        else:
            with tarfile.open(fileobj=io.BytesIO(data)) as tar:
                f = next(
                    m
                    for m in tar.getmembers()
                    if m.isfile() and Path(m.name).name == "uv"
                )
                target.write_bytes(tar.extractfile(f).read())
    target.chmod(0o755)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--local-uv", type=Path)
    prepare(parser.parse_args().local_uv)
