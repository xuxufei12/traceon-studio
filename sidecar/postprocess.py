import re
from xml.etree import ElementTree as ET
from defusedxml.ElementTree import fromstring
from defusedxml.common import DefusedXmlException

START = re.compile(r"<svg\b", re.I)
TAG = re.compile(
    r"""<!--.*?-->|<!\[CDATA\[.*?\]\]>|<(/?)([\w:.-]+)(?:[^>"'<]|"[^"]*"|'[^']*')*>""",
    re.S,
)


def extract_svg(raw: str) -> tuple[str, bool]:
    start = START.search(raw)
    if not start:
        raise ValueError("生成内容中没有 SVG 根元素。")
    source = raw[start.start() :]
    stack, end = [], 0
    for tag in TAG.finditer(source):
        # Do not skip an unfinished opener and accept an unrelated descendant.
        if "<" in source[end : tag.start()]:
            break
        name = tag.group(2)
        if name and tag.group(1):
            if not stack or stack[-1] != name:
                break
            stack.pop()
        elif name and not tag.group().endswith("/>"):
            stack.append(name)
        end = tag.end()
        if not stack:
            break
    if not end:
        raise ValueError("尚未生成完整的 SVG 标签。")
    fixed = source[:end] + "".join(f"</{name}>" for name in reversed(stack))
    try:
        fromstring(fixed)
    except (ET.ParseError, DefusedXmlException) as exc:
        raise ValueError("模型输出的 XML 无法解析。") from exc
    return fixed, bool(stack)
