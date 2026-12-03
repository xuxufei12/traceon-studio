import csv
import gc
import platform
import subprocess
from functools import lru_cache

import psutil


@lru_cache(maxsize=1)
def detect_hardware():
    import os

    system, arch = (
        platform.system(),
        platform.machine() or os.environ.get("PROCESSOR_ARCHITECTURE", "x86_64"),
    )
    ram = round(psutil.virtual_memory().total / 2**30, 1)
    cores = psutil.cpu_count(logical=False) or psutil.cpu_count() or 1
    gpu, vram, capability = "", 0.0, 0.0
    try:
        result = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.total,compute_cap",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=4,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            check=True,
        )
        gpu, memory, compute = next(
            csv.reader(result.stdout.splitlines(), skipinitialspace=True)
        )
        vram, capability = round(float(memory) / 1024, 1), float(compute)
    except (OSError, subprocess.SubprocessError, ValueError, StopIteration):
        pass
    try:
        import torch

        cuda = torch.cuda.is_available()
        mps = torch.backends.mps.is_available()
        bf16 = cuda and torch.cuda.is_bf16_supported()
    except (ImportError, OSError):
        cuda, mps, bf16 = False, False, False
    warnings = []
    if cuda:
        device = "cuda"
        precision = ("bf16" if bf16 else "fp16") if vram >= 12 else "int4"
        if vram < 8:
            warnings.append(
                "优先尝试 CUDA 4-bit。显存不足时由 CPU 编码图像、GPU 解码 SVG。"
            )
    elif mps:
        device = "mps"
        precision = (
            "bf16"
            if int(platform.mac_ver()[0].split(".")[0]) >= 14 and ram >= 16
            else "fp16"
        )
        if ram < 16:
            warnings.append("统一内存较小，已缩短生成上限。请关闭占用内存较多的应用。")
    else:
        device, precision = (
            "cpu",
            ("bf16" if system == "Windows" and ram < 24 else "fp32"),
        )
        warnings.append("当前推荐 CPU 离线运行，复杂图片可能需要数分钟或更久。")
        if gpu and not cuda:
            warnings.append(
                "检测到 NVIDIA 显卡，当前 PyTorch 无法使用 CUDA。可在向导中重新配置 GPU 运行时。"
            )
        if ram < 16:
            warnings.append("可用内存有限，生成大图可能需要更多内存。")
    limit = (
        12000
        if mps and ram < 16
        else (16384 if ram < 16 or precision == "int4" else 30000)
    )
    return dict(
        os=system,
        arch=arch,
        cpu_cores=cores,
        ram_gb=ram,
        cuda_available=cuda,
        gpu_name=gpu or (arch if mps else ""),
        vram_gb=vram,
        compute_capability=capability,
        mps_available=mps,
        recommended_device=device,
        recommended_precision=precision,
        default_max_tokens=limit,
        warnings=warnings,
    )


def select_mode(device, precision):
    h = detect_hardware()
    device = h["recommended_device"] if device == "auto" else device
    if (
        device == "cuda"
        and not h["cuda_available"]
        or device == "mps"
        and not h["mps_available"]
    ):
        raise ValueError(f"此运行环境无法使用 {device}，请在设置中选择其他设备。")
    if precision == "auto":
        if device == h["recommended_device"]:
            precision = h["recommended_precision"]
        elif device == "cuda":
            precision = (
                "int4"
                if h["vram_gb"] < 12
                else ("bf16" if h["compute_capability"] >= 8 else "fp16")
            )
        else:
            precision = "fp16" if device == "mps" else "fp32"
    if device != "cuda" and precision in ("int4", "int8"):
        raise ValueError("4-bit / 8-bit 混合量化需要 NVIDIA CUDA。")
    if device == "cpu" and precision == "fp16":
        raise ValueError("CPU 支持 FP32 或 BF16。")
    if device == "cuda" and precision == "bf16" and h["compute_capability"] < 8:
        precision = "fp16"
    return device, precision


def clear_cache(device):
    gc.collect()
    import sys

    torch = sys.modules.get("torch")
    if torch and device == "cuda" and torch.cuda.is_available():
        torch.cuda.empty_cache()
    elif torch and device == "mps" and torch.backends.mps.is_available():
        torch.mps.empty_cache()
