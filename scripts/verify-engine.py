"""Measure one real offline inference run on the prepared local runtime."""

import argparse
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "sidecar"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    parser.add_argument("--mode", choices=("gpu", "hybrid", "cpu"), default="gpu")
    parser.add_argument("--output", type=Path, default=ROOT / ".build" / "verification")
    args = parser.parse_args()
    root = args.data_dir.resolve()
    os.environ.update(
        TRACEON_DATA_DIR=str(root),
        HF_HOME=str(root / "cache/huggingface"),
        HF_HUB_OFFLINE="1",
        TRANSFORMERS_OFFLINE="1",
    )
    import torch
    from PIL import Image, ImageDraw
    from engines.local_hf_engine import LocalHFEngine
    from model_manager import ModelManager
    from postprocess import extract_svg
    from preprocess import prepare_image_2048

    device = "cpu" if args.mode == "cpu" else "cuda"
    precision = "bf16" if device == "cpu" else "int4"
    if device == "cuda":
        if not torch.cuda.is_available():
            raise SystemExit("CUDA is unavailable in this Python environment")
        torch.cuda.reset_peak_memory_stats()
    manager = ModelManager(root)
    if not manager.status()["ready"]:
        raise SystemExit(
            "Import or download the official weights in the desktop app first"
        )
    source = Image.new("RGB", (96, 96), "white")
    ImageDraw.Draw(source).ellipse((18, 18, 78, 78), fill="#207491")
    canvas, _ = prepare_image_2048(source)
    args.output.mkdir(parents=True, exist_ok=True)
    engine = LocalHFEngine()
    start = time.monotonic()
    try:
        engine.load(manager.path, device, precision, args.mode == "hybrid")
        loaded = time.monotonic()
        first, count, chunks = None, 0, []
        for text, count in engine.stream_generate(
            canvas, dict(temperature=0, max_new_tokens=4096)
        ):
            if first is None:
                first = time.monotonic()
            chunks.append(text)
        end = time.monotonic()
        svg, repaired = extract_svg("".join(chunks))
        stats = dict(
            mode=args.mode,
            precision=precision,
            tokens=count,
            seconds=round(end - start, 2),
            load_s=round(loaded - start, 2),
            first_token_s=round(first - start, 2) if first else None,
            decode_tps=round((count - 1) / max(0.01, end - first), 2) if first else 0,
            repaired=repaired,
            vision_device=str(next(engine.model.model.sam_model.parameters()).device),
            vision_dtype=str(next(engine.model.model.sam_model.parameters()).dtype),
            decoder_compute_dtype=str(engine.dtype),
            decoder_device=str(next(engine.model.model.layers[0].parameters()).device),
            peak_mib=round(torch.cuda.max_memory_allocated() / 2**20)
            if device == "cuda"
            else None,
        )
        (args.output / (args.mode + ".svg")).write_text(svg, "utf-8")
        (args.output / (args.mode + ".json")).write_text(
            json.dumps(stats, indent=2), "utf-8"
        )
        print(json.dumps(stats, indent=2))
    finally:
        engine.unload()


if __name__ == "__main__":
    main()
