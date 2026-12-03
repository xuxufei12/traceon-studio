"""Local container/codec fallback for WebViews with only one video encoder."""

import asyncio
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi import HTTPException
from fastapi.responses import Response


async def transcode_video(request, upload, target, root, max_duration):
    import imageio_ffmpeg

    other = "webm" if target == "mp4" else "mov"
    cache = Path(root) / "cache" / "video"
    cache.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=cache) as tmp:
        src, dst = Path(tmp) / "frames", Path(tmp) / ("animation." + target)
        size = 0
        try:
            with src.open("wb") as file:
                while block := await upload.read(1024**2):
                    size += len(block)
                    if size > 192 * 1024**2:
                        raise HTTPException(413, "视频超过本机转换上限。")
                    file.write(block)
        finally:
            await upload.close()
        codec = (
            [
                "-c:v",
                "libx264",
                "-vf",
                "pad=ceil(iw/2)*2:ceil(ih/2)*2",
                "-pix_fmt",
                "yuv420p",
                "-preset",
                "fast",
                "-movflags",
                "+faststart",
            ]
            if target == "mp4"
            else [
                "-c:v",
                "libvpx-vp9",
                "-b:v",
                "0",
                "-crf",
                "32",
                "-deadline",
                "realtime",
                "-cpu-used",
                "5",
            ]
        )
        cmd = [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-v",
            "error",
            "-nostdin",
            "-protocol_whitelist",
            "file,pipe",
            "-f",
            other,
            "-i",
            str(src),
            "-map",
            "0:v:0",
            "-an",
            "-t",
            str(max_duration),
            "-r",
            "30",
            *codec,
            str(dst),
        ]
        with (Path(tmp) / "encode.log").open("w+b") as log:
            process = subprocess.Popen(
                cmd,
                stdout=subprocess.DEVNULL,
                stderr=log,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            try:
                while process.poll() is None:
                    if await request.is_disconnected():
                        raise HTTPException(499, "导出已取消")
                    await asyncio.sleep(0.12)
                if process.returncode:
                    log.seek(0)
                    raise HTTPException(
                        422,
                        "本机视频编码失败：" + log.read(1000).decode(errors="replace"),
                    )
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait()
        return Response(dst.read_bytes(), media_type="video/" + target)
