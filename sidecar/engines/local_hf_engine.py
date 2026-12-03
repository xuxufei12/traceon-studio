import os
import queue
import threading
from html.parser import HTMLParser

from hardware import clear_cache, detect_hardware
from .base import BaseSVGEngine
from .unlimited_svg_patch import patch_model


class SVGCompletion(HTMLParser):
    """Track complete SVG tags across token boundaries, including nested viewports."""

    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.depth = 0
        self.done = False
        self.parts = []

    def consume(self, text):
        self.parts.append(text)
        if ">" in text:
            self.feed("".join(self.parts))
            self.parts.clear()
        return self.done

    def handle_starttag(self, tag, attrs):
        if tag == "svg" and not self.done:
            self.depth += 1

    def handle_endtag(self, tag):
        if tag == "svg" and self.depth:
            self.depth -= 1
            self.done = self.depth == 0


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
            if quant and torch.cuda.is_bf16_supported(including_emulation=False)
            else ("fp16" if quant else precision)
        )
        self.dtype = {
            "bf16": torch.bfloat16,
            "fp16": torch.float16,
            "fp32": torch.float32,
        }[compute]
        from .offload import pytorch_shard_metadata, placement, keep_vision_on_cpu

        options = {"low_cpu_mem_usage": True}
        if quant:
            import json

            n_layers = json.loads((path / "config.json").read_text("utf-8"))[
                "num_hidden_layers"
            ]
            options.update(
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
        with pytorch_shard_metadata(path):
            self.model = AutoModel.from_pretrained(
                str(path),
                torch_dtype=self.dtype,
                use_safetensors=True,
                attn_implementation="eager",
                **options,
                **common,
            ).eval()
        if not quant:
            self.model.to(device)
        if hybrid:
            self.vision_dtype = keep_vision_on_cpu(self.model, self.dtype)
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
        completion = SVGCompletion()

        class CancelStoppingCriteria(StoppingCriteria):
            def __call__(self, input_ids, scores, **kwargs):
                return stop.is_set() or svg_done.is_set()

        # Default TextIteratorStreamer buffers entire words. Vector paths can have
        # thousands of tokens without a space. Flush each complete Unicode prefix.
        class TokenStreamer(TextIteratorStreamer):
            count = 0
            pending = None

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
                    if completion.consume(value_text):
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
            .to(
                "cpu" if self.hybrid else device,
                self.vision_dtype if self.hybrid else self.dtype,
            )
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
