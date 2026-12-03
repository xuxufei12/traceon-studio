import pytest
from postprocess import extract_svg


def test_complete():
    svg = "<svg><text>a &amp; b</text></svg>"
    assert extract_svg("prefix\n" + svg + "\nend") == (svg, False)


def test_truncation_and_quoted_angle():
    fixed, repaired = extract_svg('<svg><g><path title="a>b"/><path d="M')
    assert repaired and fixed == '<svg><g><path title="a>b"/></g></svg>'


def test_missing():
    with pytest.raises(ValueError):
        extract_svg("still thinking")
