from engines.unlimited_svg_patch import patch_model, NEW
from engines.local_hf_engine import prompt_tokens
from engines.offload import plans
from types import SimpleNamespace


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
