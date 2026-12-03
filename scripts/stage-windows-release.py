"""Collect the native executable, matching resources and installers in release/."""

import argparse
import hashlib
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def stage(build, output):
    build, output = Path(build).resolve(), Path(output).resolve()
    portable, installers = output / "windows-x64", output / "installers"
    portable.mkdir(parents=True, exist_ok=True)
    installers.mkdir(parents=True, exist_ok=True)
    exe = portable / "TraceOn Studio.exe"
    shutil.copy2(build / "traceon-studio.exe", exe)
    resources = build / "resources"
    for src in resources.rglob("*"):
        rel = src.relative_to(resources)
        if src.is_file() and src.name != ".gitkeep" and "__pycache__" not in rel.parts:
            dst = portable / "resources" / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    (portable / "traceon-portable.flag").write_text(
        "Use the project data directory two levels above this executable.\n",
        encoding="utf-8",
    )
    artifacts = [exe]
    for sub, pattern in (("msi", "*.msi"), ("nsis", "*.exe")):
        found = list((build / "bundle" / sub).glob(pattern))
        if len(found) != 1:
            raise RuntimeError(f"Expected one {sub} installer, found {len(found)}")
        dst = installers / found[0].name
        shutil.copy2(found[0], dst)
        artifacts.append(dst)
    lines = []
    for dst in artifacts:
        with dst.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        lines.append(digest + "  " + dst.relative_to(output).as_posix())
        print(dst.name, f"{dst.stat().st_size / 2**20:.2f} MiB")
    (output / "SHA256SUMS.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("build", type=Path)
    cli.add_argument("--output", type=Path, default=ROOT / "release")
    args = cli.parse_args()
    stage(args.build, args.output)
