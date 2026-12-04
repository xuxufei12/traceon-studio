import argparse
import asyncio
import hmac
import io
import json
import os
import secrets
import socket
import sys
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
from uuid import UUID
from importlib.util import find_spec

import psutil
import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from PIL import Image
from pydantic import BaseModel, Field, ValidationError
from engines.local_hf_engine import LocalHFEngine
from engines.offload import plans, retryable
from hardware import detect_hardware, select_mode
from model_manager import ModelManager
from postprocess import extract_svg
from preprocess import prepare_image_2048

PRESETS = {"precise": 0.0, "balanced": 0.3, "artistic": 0.7, "custom": 0.3}
MAX_IMAGE_BYTES = 48 * 1024**2


class Config(BaseModel):
    task_id: UUID
    preset: Literal["precise", "balanced", "artistic", "custom"] = "precise"
    temperature: float | None = Field(default=None, ge=0, le=2)
    max_new_tokens: int | None = Field(default=None, ge=4096, le=30000)
    device: Literal["auto", "cpu", "cuda", "mps", "mock"] = "auto"
    precision: Literal["auto", "bf16", "fp16", "fp32", "int4", "int8"] = "auto"
    offload: Literal["auto", "vision-cpu", "off"] = "auto"


class Directory(BaseModel):
    local_dir: str = Field(min_length=1)


class Download(BaseModel):
    source: Literal["modelscope", "huggingface"]
    target_dir: str = ""
    hf_token: str = ""


class Settings(BaseModel):
    idle_minutes: Literal[0, 5, 10, 30]


def data_root():
    if os.getenv("TRACEON_DATA_DIR"):
        return Path(os.environ["TRACEON_DATA_DIR"])
    base = (
        Path(os.environ.get("LOCALAPPDATA", Path.home()))
        if os.name == "nt"
        else Path.home() / "Library/Application Support"
    )
    return base / "TraceOnStudio"


def sse(event, data):
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def failure(exc):
    msg = str(exc)
    if (
        isinstance(exc, MemoryError)
        or "out of memory" in msg.lower()
        or "allocate memory" in msg.lower()
    ):
        return dict(
            code="OOM",
            message="本机内存或显存不足。",
            suggestion="在设置中切换 4-bit 量化或降低 Token 上限，释放内存后重试。",
        )
    if isinstance(exc, FileNotFoundError):
        return dict(
            code="MODEL_NOT_FOUND",
            message=msg,
            suggestion="打开模型管理，下载或导入完整模型。",
        )
    return dict(
        code="RUNTIME_ERROR",
        message=msg or type(exc).__name__,
        suggestion="检查设备与精度设置，或在向导中重新配置运行时。",
    )


def create_app(root, secret, mock=False, *, idle_clock=time.monotonic, idle_poll=3):
    manager = ModelManager(root)
    if mock:
        from engines.mock_engine import MockEngine

        engine = MockEngine()
    else:
        engine = LocalHFEngine()
    active = {}
    guard = threading.Lock()
    last_used = idle_clock()

    def unload_model():
        engine.unload()
        manager.clear_quant_cache()

    async def idle():
        while True:
            await asyncio.sleep(idle_poll)
            mins = manager.config.get("idle_minutes", 10)
            if (
                mins
                and engine.loaded
                and idle_clock() - last_used >= mins * 60
                and guard.acquire(False)
            ):
                try:
                    await asyncio.to_thread(unload_model)
                finally:
                    guard.release()

    @asynccontextmanager
    async def lifetime(app):
        timer = asyncio.create_task(idle())
        yield
        timer.cancel()
        manager.cancel.set()
        engine.cancel()
        await asyncio.gather(timer, return_exceptions=True)

    app = FastAPI(lifespan=lifetime, docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def authenticate(request: Request, handler):
        if not hmac.compare_digest(
            request.headers.get("authorization", ""), "Bearer " + secret
        ):
            return JSONResponse({"detail": "本机会话已失效"}, status_code=401)
        return await handler(request)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://tauri.localhost",
            "https://tauri.localhost",
            "tauri://localhost",
            "http://127.0.0.1:1420",
        ],
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

    def reserve():
        if not guard.acquire(False):
            raise HTTPException(409, "本机正在处理其他任务。")

    @app.get("/hardware")
    def hardware():
        return detect_hardware()

    @app.get("/health")
    def health():
        h = detect_hardware()
        used = psutil.Process().memory_info().rss / 2**20
        torch = sys.modules.get("torch")
        if torch and engine.loaded:
            if engine.device == "cuda":
                used = torch.cuda.memory_allocated() / 2**20
            elif engine.device == "mps":
                used = torch.mps.current_allocated_memory() / 2**20
        return dict(
            status="ok",
            version="1.0.1",
            local_video=find_spec("imageio_ffmpeg") is not None,
            device="mock"
            if mock
            else (engine.device if engine.loaded else h["recommended_device"]),
            precision="test"
            if mock
            else (engine.precision if engine.loaded else h["recommended_precision"]),
            model_loaded=engine.loaded,
            memory_used_mb=round(used, 1),
            cpu_vision=getattr(engine, "hybrid", False) and engine.loaded,
        )

    @app.get("/models/status")
    def status():
        return manager.status()

    @app.post("/models/import-local")
    def bind(body: Directory):
        reserve()
        try:
            result = manager.bind(body.local_dir)
            unload_model()
            return result
        except (ValueError, OSError) as exc:
            raise HTTPException(422, str(exc)) from exc
        finally:
            guard.release()

    @app.post("/models/migrate")
    def migrate(body: Directory):
        reserve()
        try:
            unload_model()
            return manager.migrate(body.local_dir)
        except (ValueError, OSError) as exc:
            raise HTTPException(422, str(exc)) from exc
        finally:
            guard.release()

    @app.post("/models/unload")
    def unload():
        reserve()
        try:
            unload_model()
            return {"unloaded": True}
        finally:
            guard.release()

    @app.post("/models/clear-cache")
    def clear_cache():
        reserve()
        try:
            return {"freed_bytes": manager.clear_quant_cache(strict=True)}
        except OSError as exc:
            raise HTTPException(
                409, "缓存仍被占用，请释放模型或退出旧版程序后重试。"
            ) from exc
        finally:
            guard.release()

    @app.post("/settings")
    def settings(body: Settings):
        manager.save(idle_minutes=body.idle_minutes)
        return body

    async def bridge(worker, cancel):
        # Keep ownership of the device until the thread really exits, even on disconnection.
        loop = asyncio.get_running_loop()
        events = asyncio.Queue()

        def emit(name, data):
            loop.call_soon_threadsafe(events.put_nowait, sse(name, data))

        def run():
            try:
                worker(emit)
            except Exception as exc:
                emit("error", failure(exc))
            finally:
                loop.call_soon_threadsafe(events.put_nowait, None)

        task = asyncio.create_task(asyncio.to_thread(run))
        completed = False
        try:
            while (msg := await events.get()) is not None:
                yield msg
            completed = True
        finally:
            if not completed and not task.done():
                cancel()
            await asyncio.shield(task)

    @app.post("/models/download")
    def download(body: Download):
        reserve()
        manager.cancel.clear()

        def work(emit):
            try:
                for state in manager.download(
                    body.source, body.target_dir, body.hf_token
                ):
                    emit("progress", state)
            except InterruptedError:
                emit("cancelled", {"done": False})
            except Exception as exc:
                emit(
                    "error",
                    dict(
                        code="DOWNLOAD_ERROR",
                        message=str(exc),
                        suggestion="保留了下载进度，可以更换来源继续。",
                    ),
                )
            finally:
                guard.release()

        return StreamingResponse(
            bridge(work, manager.cancel.set), media_type="text/event-stream"
        )

    @app.post("/models/cancel-download")
    def cancel_download():
        manager.cancel.set()
        return {"cancelled": True}

    @app.post("/generate")
    async def generate(image: UploadFile = File(...), config: str = Form(...)):
        nonlocal last_used
        try:
            cfg = Config.model_validate_json(config)
        except ValidationError as exc:
            raise HTTPException(422, str(exc)) from exc
        if cfg.device == "mock" and not mock:
            raise HTTPException(422, "测试设备未启用。")
        blob = await image.read(MAX_IMAGE_BYTES + 1)
        await image.close()
        if len(blob) > MAX_IMAGE_BYTES:
            raise HTTPException(413, "图片超过 48 MB。")
        reserve()
        task_id = str(cfg.task_id)
        requested = threading.Event()

        def cancel():
            if active.get(task_id) is cancel:
                requested.set()
                engine.cancel()

        engine.stop.clear()
        active[task_id] = cancel

        def work(emit):
            nonlocal last_used
            count, chunks = 0, []
            try:
                emit(
                    "status",
                    dict(stage="preprocessing", message="正在校正方向与画布尺寸"),
                )
                with Image.open(io.BytesIO(blob)) as im:
                    if im.width * im.height > 48_000_000:
                        raise ValueError("图片像素过多，请先缩小到 4800 万像素以内。")
                    padded, meta = prepare_image_2048(im)
                dev, prec = (
                    ("mock", "test") if mock else select_mode(cfg.device, cfg.precision)
                )
                if not mock and manager.inspect(manager.path):
                    raise FileNotFoundError("本地模型文件缺失或不完整。")
                args = cfg.model_dump()
                args["temperature"] = (
                    PRESETS[cfg.preset] if cfg.temperature is None else cfg.temperature
                )
                args["max_new_tokens"] = (
                    cfg.max_new_tokens or detect_hardware()["default_max_tokens"]
                )
                start = time.monotonic()
                attempts = plans(dev, prec, cfg.offload, cfg.device == "auto")
                for i, (device, precision, hybrid) in enumerate(attempts):
                    if requested.is_set():
                        break
                    engine.stop.clear()
                    count, chunks = 0, []
                    label = (
                        "CPU 视觉编码 / CUDA 4-bit 解码"
                        if hybrid
                        else f"{device.upper()} / {precision.upper()}"
                    )
                    emit(
                        "meta",
                        dict(
                            task_id=task_id,
                            preprocess=meta,
                            device_used=device,
                            precision_used=precision,
                            cpu_vision=hybrid,
                        ),
                    )
                    emit(
                        "status",
                        dict(
                            stage="loading_model",
                            message=("显存回退，切换至 " if i else "加载 ") + label,
                            reset=bool(i),
                        ),
                    )
                    try:
                        if mock:
                            engine.load(manager.path, device, precision)
                        else:
                            engine.load(manager.path, device, precision, hybrid)
                        if requested.is_set():
                            break
                        emit(
                            "status",
                            dict(stage="encoding_image", message=label + " · 编码图像"),
                        )
                        first_token = None
                        for chunk, count in engine.stream_generate(padded, args):
                            if first_token is None:
                                first_token = time.monotonic()
                                emit(
                                    "status",
                                    dict(
                                        stage="generating",
                                        message=label + " · 绘制图层",
                                    ),
                                )
                            chunks.append(chunk)
                            dt = time.monotonic() - first_token
                            elapsed = time.monotonic() - start
                            emit(
                                "token",
                                dict(
                                    chunk=chunk,
                                    token_count=count,
                                    tokens_per_sec=round((count - 1) / dt, 1)
                                    if dt > 0.01
                                    else 0,
                                    elapsed_ms=int(elapsed * 1000),
                                ),
                            )
                        break
                    except Exception as exc:
                        if (
                            not retryable(exc)
                            or i + 1 == len(attempts)
                            or requested.is_set()
                        ):
                            raise
                    # Release Python exception frames before freeing allocator caches.
                    unload_model()
                raw = "".join(chunks)
                if requested.is_set():
                    try:
                        partial, _ = extract_svg(raw)
                    except ValueError:
                        partial = ""
                    emit(
                        "cancelled",
                        dict(
                            task_id=task_id,
                            partial_svg=partial,
                            token_count=count,
                            repaired=True,
                        ),
                    )
                else:
                    try:
                        svg, repaired = extract_svg(raw)
                        emit(
                            "complete",
                            dict(
                                task_id=task_id,
                                raw_svg=svg,
                                repaired=repaired,
                                token_count=count,
                                elapsed_ms=int((time.monotonic() - start) * 1000),
                            ),
                        )
                    except ValueError as exc:
                        emit(
                            "error",
                            dict(
                                code="INVALID_SVG",
                                message=str(exc),
                                suggestion="可重试均衡预设或提高生成上限。",
                            ),
                        )
            except Exception as exc:
                issue = failure(exc)
                if issue["code"] == "OOM" or not engine.loaded:
                    unload_model()
                emit("error", issue)
            finally:
                active.pop(task_id, None)
                last_used = idle_clock()
                guard.release()

        return StreamingResponse(
            bridge(work, cancel),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-store"},
        )

    @app.post("/exports/video/{target}")
    async def export_video(
        target: Literal["mp4", "webm"],
        request: Request,
        video: UploadFile = File(...),
        max_duration: float = Form(30.0, gt=0, le=30),
    ):
        from video_export import transcode_video

        return await transcode_video(request, video, target, root, max_duration)

    @app.post("/generate/{task_id}/cancel")
    def cancel_task(task_id: str):
        cancel = active.get(task_id)
        if cancel is None:
            raise HTTPException(404, "任务已结束。")
        cancel()
        return {"cancelled": True}

    return app


async def serve():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dev-mock", action="store_true")
    parser.add_argument("--parent", type=int)
    args = parser.parse_args()
    secret = os.environ.get("TRACEON_SESSION") or secrets.token_urlsafe(32)
    app = create_app(
        data_root(), secret, args.dev_mock or os.getenv("TRACEON_DEV_MOCK") == "1"
    )
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        sock.listen()
        port = sock.getsockname()[1]
        server = uvicorn.Server(
            uvicorn.Config(
                app, host="127.0.0.1", port=port, log_level="warning", access_log=False
            )
        )
        task = asyncio.create_task(server.serve(sockets=[sock]))
        while not server.started and not task.done():
            await asyncio.sleep(0.02)
        if server.started:
            print(f"READY port={port}", flush=True)
        while args.parent and not task.done():
            if not psutil.pid_exists(args.parent):
                os._exit(0)
            await asyncio.sleep(1)
        await task


if __name__ == "__main__":
    asyncio.run(serve())
