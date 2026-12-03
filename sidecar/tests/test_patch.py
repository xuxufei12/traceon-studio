import sys
from types import SimpleNamespace

import hardware
import pytest
from engines.local_hf_engine import SVGCompletion, prompt_tokens
from engines.offload import cpu_vision_dtype, plans
from engines.unlimited_svg_patch import NEW, patch_model
from hardware import cuda_precision


def test_idempotent_backup(tmp_path):
    code = tmp_path / "modeling_unlimitedsvg.py"
    original = b"x.masked_scatter_(images_seq_mask[idx].unsqueeze(-1).cuda(), data)\r\n"
    code.write_bytes(original)
    assert patch_model(tmp_path)
    assert not patch_model(tmp_path)
    assert NEW in code.read_text() and ".cuda()" not in code.read_text()
    assert code.with_suffix(".py.bak").read_bytes() == original


def test_prompt():
    def encode(value, add_special_tokens):
        assert value == " SVG:" and not add_special_tokens
        return [31, 32]

    ids, mask = prompt_tokens(SimpleNamespace(encode=encode))
    assert ids == [0] + [128815] * 1057 + [31, 32]
    assert mask == [False] + [True] * 1057 + [False, False]


def test_gpu_first_fallbacks():
    assert plans("cuda", "int4", "auto", True) == [
        ("cuda", "int4", False),
        ("cuda", "int4", True),
        ("cpu", "bf16", False),
    ]
    assert plans("cuda", "bf16", "vision-cpu", False) == [("cuda", "int4", True)]
    assert plans("cuda", "fp16", "off", False) == [("cuda", "fp16", False)]
    assert [precision for _, precision, _ in plans("cuda", "bf16", "auto", True)] == [
        "bf16",
        "int8",
        "int4",
        "int4",
        "bf16",
    ]


@pytest.mark.parametrize(
    "gib,expected",
    [
        (9727 / 1024, "int4"),
        (9.5, "int8"),
        (10, "int8"),
        (11, "int8"),
        (11775 / 1024, "int8"),
        (11.5, "bf16"),
        (12282 / 1024, "bf16"),
    ],
)
def test_vram_recommendation_and_fallback(gib, expected):
    assert cuda_precision(gib, True) == expected
    assert cuda_precision(gib, False) == ("fp16" if expected == "bf16" else expected)
    if expected == "int8":
        assert plans("cuda", expected, "auto", True) == [
            ("cuda", "int8", False),
            ("cuda", "int4", False),
            ("cuda", "int4", True),
            ("cpu", "bf16", False),
        ]


def test_nested_svg_stops_only_at_complete_root_end():
    completion = SVGCompletion()
    for chunk in [
        "prefix </svg><S",
        "VG width='10'>",
        "<!-- </SVG> -->",
        "<svg a='x>y'>",
        "<SvG/>",
        "<g/></s",
        "vg>",
        "<text>&lt;/svg&gt;</text>",
        "<![CDATA[</svg>]]>",
        "</S",
        "vG",
    ]:
        assert not completion.consume(chunk)
    assert completion.consume(">")
    assert SVGCompletion().consume("<svg />")


@pytest.mark.parametrize(
    "mib,expected", [(9727, "int4"), (11775, "int8"), (12282, "bf16")]
)
def test_reported_memory_reaches_auto_selection_without_rounding(
    monkeypatch, mib, expected
):
    hardware.detect_hardware.cache_clear()
    try:
        cuda = SimpleNamespace(
            is_available=lambda: True,
            is_bf16_supported=lambda *, including_emulation: not including_emulation,
        )
        torch = SimpleNamespace(
            cuda=cuda,
            backends=SimpleNamespace(mps=SimpleNamespace(is_available=lambda: False)),
        )
        monkeypatch.setitem(sys.modules, "torch", torch)
        monkeypatch.setattr(
            hardware.subprocess,
            "run",
            lambda *args, **kwargs: SimpleNamespace(stdout=f"Test GPU, {mib}, 8.9\n"),
        )
        assert hardware.detect_hardware()["vram_gb"] == mib / 1024
        assert hardware.select_mode("auto", "auto") == ("cuda", expected)
    finally:
        hardware.detect_hardware.cache_clear()


def test_cpu_vision_uses_float32_when_bf16_kernel_is_unavailable(monkeypatch):
    def unsupported(*args):
        raise NotImplementedError("CPU BF16 unavailable")

    fake = SimpleNamespace(
        ones=lambda *args, **kwargs: 1, mm=unsupported, bfloat16="bf16", float32="fp32"
    )
    monkeypatch.setitem(sys.modules, "torch", fake)
    assert cpu_vision_dtype() == "fp32"
