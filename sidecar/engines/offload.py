"""CUDA-first placement with an optional CPU vision stage."""

from contextlib import contextmanager, ExitStack
from pathlib import Path
from unittest.mock import patch


@contextmanager
def pytorch_shard_metadata(source):
    """Transformers 4.46 expects a format on original Unlimited-SVG shards."""
    import safetensors
    from transformers import modeling_utils

    shards = {p.resolve() for p in source.glob("model*.safetensors")}
    original = safetensors.safe_open

    class PTReader:
        def __init__(self, reader):
            self.reader = reader

        def __enter__(self):
            self.reader.__enter__()
            return self

        def __exit__(self, *exc):
            return self.reader.__exit__(*exc)

        def metadata(self):
            value = self.reader.metadata()
            return {"format": "pt"} if value is None else value

        def __getattr__(self, key):
            return getattr(self.reader, key)

    def open_shard(filename, *args, **kwargs):
        reader = original(filename, *args, **kwargs)
        return PTReader(reader) if Path(filename).resolve() in shards else reader

    # modeling_utils captured its alias at import time. File tensors still use
    # the normal Rust reader and its original mmap for both loading paths.
    with ExitStack() as stack:
        for module in (safetensors, modeling_utils):
            stack.enter_context(patch.object(module, "safe_open", open_shard))
        yield


def cpu_vision_dtype():
    import torch

    # Probe an actual CPU kernel. CUDA BF16 support concerns only the decoder.
    try:
        x = torch.ones((1, 1), device="cpu", dtype=torch.bfloat16)
        torch.mm(x, x)
        return torch.bfloat16
    except (RuntimeError, NotImplementedError):
        return torch.float32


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


def keep_vision_on_cpu(model, decoder_dtype):
    import torch
    from accelerate.hooks import remove_hook_from_module

    # Accelerate's normal offload moves CPU weights to the GPU for each call.
    # Here the visual forward pass actually executes on CPU. Only the projector's
    # result crosses back before token embeddings and autoregressive decoding.
    dtype = cpu_vision_dtype()
    decoder_device = model.model.embed_tokens.weight.device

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
        lambda _, args, out: out.to(decoder_device, dtype=decoder_dtype)
    )
    return dtype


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
        if precision not in ("int8", "int4"):
            result.append(("cuda", "int8", False))
        if precision != "int4":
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
            "cublaslt ran into an error",
            "not currently implemented for the mps",
            "bfloat16 is not supported",
        )
    )
