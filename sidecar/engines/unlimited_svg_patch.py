import os
import re
from pathlib import Path
from tempfile import NamedTemporaryFile

OLD = re.compile(r"images_seq_mask\[idx\]\.unsqueeze\(-1\)\.cuda\(\)")
NEW = "images_seq_mask[idx].unsqueeze(-1).to(inputs_embeds.device)"


def patch_model(path: Path) -> bool:
    file = path / "modeling_unlimitedsvg.py"
    original = file.read_bytes()
    source = original.decode("utf-8")
    updated, n = OLD.subn(NEW, source)
    if not n:
        if NEW in source:
            return False
        raise ValueError(
            "模型 forward 实现与支持版本不匹配，请重新导入官方 Unlimited-SVG。"
        )
    backup = file.with_suffix(".py.bak")
    if not backup.exists():
        with backup.open("xb") as out:
            out.write(original)
    with NamedTemporaryFile(dir=path, delete=False) as out:
        tmp = Path(out.name)
        out.write(updated.encode("utf-8"))
    try:
        os.replace(tmp, file)
    finally:
        tmp.unlink(missing_ok=True)
    return True
