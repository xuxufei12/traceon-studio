import os
import queue
import threading

from hardware import clear_cache, detect_hardware
from .base import BaseSVGEngine
from .unlimited_svg_patch import patch_model


def weight_options(path):
    from safetensors import safe_open
    from safetensors.torch import load_file

    shards = list(path.glob("model*.safetensors"))
    if len(shards) == 1:
        with safe_open(str(shards[0]), framework="pt", device="cpu") as shard:
            metadata = shard.metadata()
        if metadata is None:
            return {
                "low_cpu_mem_usage": False,
                "state_dict": load_file(str(shards[0]), device="cpu"),
            }
    return {"low_cpu_mem_usage": True}


def prompt_tokens(tokenizer):
    vision = ([128815] * 32 + [128815]) * 32 + [128815]
    tail = tokenizer.encode(" SVG:", add_special_tokens=False)
    return [0, *vision, *tail], [False, *([True] * len(vision)), *([False] * len(tail))]


class LocalHFEngine(BaseSVGEngine):
    def __init__(self):
        super().__init__()
        self.model = self.tokenizer = self.key = None

    def load(self, path, device, precision, hybrid=False):
        if self.loaded and self.key == (path, device, precision, hybrid):
            return
        self.unload()
        if not path or not path.is_dir():
            raise FileNotFoundError("请先下载或导入 Unlimited-SVG 模型。")
        # Downloads use an independent HTTPS client only when requested by the user.
        os.environ.update(
            HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1"
        )
        import torch
        from transformers import AutoModel, AutoTokenizer, BitsAndBytesConfig

        patch_model(path)
        self.device, self.precision = device, precision
        if device == "cpu" or hybrid:
            torch.set_num_threads(detect_hardware()["cpu_cores"])
        quant = precision in ("int4", "int8")
        compute = (
            "bf16"
            if quant and torch.cuda.is_bf16_supported()
            else ("fp16" if quant else precision)
        )
        self.dtype = {
            "bf16": torch.bfloat16,
            "fp16": torch.float16,
            "fp32": torch.float32,
        }[compute]
        from .offload import quantized_source, placement, keep_vision_on_cpu

        source = quantized_source(path) if quant else path
        options = weight_options(source)
        if quant:
            import json

            n_layers = json.loads((path / "config.json").read_text("utf-8"))[
                "num_hidden_layers"
            ]
            options.update(
                low_cpu_mem_usage=True,
                device_map=placement(hybrid, n_layers),
                quantization_config=BitsAndBytesConfig(
                    load_in_4bit=precision == "int4",
                    load_in_8bit=precision == "int8",
                    bnb_4bit_quant_type="nf4",
                    bnb_4bit_compute_dtype=self.dtype,
                    llm_int8_enable_fp32_cpu_offload=hybrid,
                    llm_int8_skip_modules=[
                        "vision_model",
                        "sam_model",
                        "projector",
                        "lm_head",
                    ],
                ),
            )
        common = dict(local_files_only=True, trust_remote_code=True)
        self.tokenizer = AutoTokenizer.from_pretrained(str(path), **common)
        self.model = AutoModel.from_pretrained(
            str(source),
            torch_dtype=self.dtype,
            use_safetensors=True,
            attn_implementation="eager",
            **options,
            **common,
        ).eval()
        if not quant:
            self.model.to(device)
        if hybrid:
            keep_vision_on_cpu(self.model, self.dtype)
        embed = self.model.model.vision_model.embeddings
        embed.position_ids = torch.arange(
            embed.num_positions, device=embed.position_embedding.weight.device
        ).expand(1, -1)
        from .vision_memory import enable_bounded_attention

        enable_bounded_attention(self.model)
        self.key, self.loaded = (path, device, precision, hybrid), True
        self.hybrid = hybrid

    def stream_generate(self, image, config):
        import torch
        from torchvision.transforms.functional import normalize, to_tensor
        from transformers import (
            StoppingCriteria,
            StoppingCriteriaList,
            TextIteratorStreamer,
        )

        stop = self.stop
        svg_done = threading.Event()

        class CancelStoppingCriteria(StoppingCriteria):
            def __call__(self, input_ids, scores, **kwargs):
                return stop.is_set() or svg_done.is_set()

        # Default TextIteratorStreamer buffers entire words. Vector paths can have
        # thousands of tokens without a space. Flush each complete Unicode prefix.
        class TokenStreamer(TextIteratorStreamer):
            count = 0
            pending = None
            tail = ""

            def put(self, value):
                if self.next_tokens_are_prompt:
                    self.next_tokens_are_prompt = False
                    self.pending = []
                    return
                ids = value.reshape(-1).tolist()
                self.count += len(ids)
                self.pending.extend(ids)
                value_text = self.tokenizer.decode(
                    self.pending,
                    skip_special_tokens=True,
                    clean_up_tokenization_spaces=False,
                )
                if not value_text.endswith("\ufffd"):
                    self.tail = (self.tail + value_text)[-64:]
                    if "</svg>" in self.tail:
                        svg_done.set()
                    self.text_queue.put((value_text, self.count))
                    self.pending.clear()

            def end(self):
                if self.pending:
                    self.text_queue.put(
                        (
                            self.tokenizer.decode(
                                self.pending, skip_special_tokens=True
                            ),
                            self.count,
                        )
                    )
                self.text_queue.put(None)

        ids, mask = prompt_tokens(self.tokenizer)
        device = self.device
        visual = (
            normalize(to_tensor(image), [0.5] * 3, [0.5] * 3)
            .unsqueeze(0)
            .to(device, self.dtype)
        )
        inputs = torch.tensor([ids], device=device, dtype=torch.long)
        streamer = TokenStreamer(
            self.tokenizer, skip_prompt=True, skip_special_tokens=True, timeout=0.3
        )
        temperature = config["temperature"]
        sampling = (
            {"do_sample": False}
            if temperature <= 0.01
            else dict(do_sample=True, temperature=temperature, top_p=0.95)
        )
        failure = []

        def worker():
            try:
                with torch.inference_mode():
                    self.model.generate(
                        input_ids=inputs,
                        attention_mask=torch.ones_like(inputs),
                        images=[(torch.zeros_like(visual), visual)],
                        images_seq_mask=torch.tensor(
                            [mask], device=device, dtype=torch.bool
                        ),
                        images_spatial_crop=torch.tensor(
                            [[1, 1]], device=device, dtype=torch.long
                        ),
                        streamer=streamer,
                        stopping_criteria=StoppingCriteriaList(
                            [CancelStoppingCriteria()]
                        ),
                        max_new_tokens=config["max_new_tokens"],
                        no_repeat_ngram_size=0,
                        repetition_penalty=1.0,
                        use_cache=True,
                        **sampling,
                    )
            except Exception as exc:
                failure.append(exc)
                streamer.text_queue.put(None)

        thread = threading.Thread(target=worker, name="local-decoder")
        thread.start()
        try:
            while True:
                try:
                    item = streamer.text_queue.get(timeout=0.3)
                except queue.Empty:
                    if not thread.is_alive():
                        break
                    continue
                if item is None:
                    break
                yield item
        finally:
            stop.set()
            thread.join()
            del inputs, visual
            clear_cache(device)
        if failure:
            raise failure[0]

    def unload(self):
        self.model = self.tokenizer = self.key = None
        self.loaded = False
        clear_cache(self.device)
