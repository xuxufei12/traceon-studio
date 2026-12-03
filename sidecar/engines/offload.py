"""CUDA-first placement with an optional CPU vision stage."""

import hashlib
import json
import os
import shutil
import struct
from pathlib import Path
from tempfile import NamedTemporaryFile


def quantized_source(source):
    from safetensors import safe_open

    shards = list(source.glob("model*.safetensors"))
    if len(shards) != 1:
        return source
    shard = shards[0]
    with safe_open(str(shard), framework="pt", device="cpu") as f:
        if f.metadata() is not None:
            return source
    # Transformers 4.46 discards state_dict when the quantizer sets low_cpu_mem_usage.
    # Add the PT metadata to a cached copy, preserving the official shard byte-for-byte.
    stat = shard.stat()
    key = hashlib.sha256(
        f"{shard.resolve()}:{stat.st_size}:{stat.st_mtime_ns}".encode()
    ).hexdigest()[:16]
    directory = (
        Path(os.environ.get("TRACEON_DATA_DIR", source.parent.parent))
        / "cache"
        / ("quant-" + key)
    )
    directory.mkdir(parents=True, exist_ok=True)
    for f in source.iterdir():
        if f.suffix in (".json", ".py") and not f.name.endswith(".index.json"):
            shutil.copy2(f, directory / f.name)
    dest = directory / "model.safetensors"
    with shard.open("rb") as src:
        (length,) = struct.unpack("<Q", src.read(8))
        header = json.loads(src.read(length))
        header["__metadata__"] = {"format": "pt"}
        encoded = json.dumps(header, separators=(",", ":")).encode()
        encoded += b" " * (-len(encoded) % 8)
        expected = stat.st_size - length + len(encoded)
        if dest.is_file() and dest.stat().st_size == expected:
            return directory
        with NamedTemporaryFile(dir=directory, suffix=".part", delete=False) as out:
            temp = Path(out.name)
            try:
                out.write(struct.pack("<Q", len(encoded)))
                out.write(encoded)
                shutil.copyfileobj(src, out, 8 * 1024**2)
            except BaseException:
                out.close()
                temp.unlink(missing_ok=True)
                raise
    temp.replace(dest)
    return directory


VISION = ("sam_model", "vision_model", "projector")


def placement(hybrid, layers):
    if not hybrid:
        return {"": 0}
    device_map = {"model." + k: "cpu" for k in VISION}
    for name in (
        "model.embed_tokens",
        "model.image_newline",
        "model.view_seperator",
        "model.norm",
        "lm_head",
    ):
        device_map[name] = 0
    device_map.update({f"model.layers.{i}": 0 for i in range(layers)})
    return device_map


def keep_vision_on_cpu(model, dtype):
    import torch
    from accelerate.hooks import remove_hook_from_module

    # Accelerate's normal offload moves CPU weights to the GPU for each call.
    # Here the visual forward pass actually executes on CPU. Only the projector's
    # result crosses back before token embeddings and autoregressive decoding.
    def inputs_cpu(_, args):
        return tuple(
            t.to("cpu", dtype=dtype)
            if torch.is_tensor(t) and t.is_floating_point()
            else t
            for t in args
        )

    for name in VISION:
        module = getattr(model.model, name)
        remove_hook_from_module(module, recurse=True)
        module.to(device="cpu", dtype=dtype)
        module.register_forward_pre_hook(inputs_cpu)
    model.model.projector.register_forward_hook(
        lambda _, args, out: out.to("cuda:0", dtype=dtype)
    )


def plans(device, precision, offload, auto_device, cpu_precision="bf16"):
    if device == "mps" and offload == "auto":
        choices = [("mps", precision, False)]
        if precision == "bf16":
            choices.append(("mps", "fp16", False))
        if auto_device:
            choices.append(("cpu", "fp32", False))
        return choices
    if device != "cuda":
        return [(device, precision, False)]
    if offload == "vision-cpu":
        return [("cuda", "int4", True)]
    result = [(device, precision, False)]
    if offload == "auto":
        if precision not in ("int4", "int8"):
            result.append(("cuda", "int4", False))
        result.append(("cuda", "int4", True))
        if auto_device:
            result.append(("cpu", cpu_precision, False))
    return result


def retryable(exc):
    msg = str(exc).lower()
    return isinstance(exc, MemoryError) or any(
        term in msg
        for term in (
            "out of memory",
            "allocate memory",
            "not enough memory",
            "cuda error",
            "cuda setup failed",
            "requires bitsandbytes",
            "bitsandbytes is not available",
            "driver version",
            "no kernel image",
            "not currently implemented for the mps",
            "bfloat16 is not supported",
        )
    )
