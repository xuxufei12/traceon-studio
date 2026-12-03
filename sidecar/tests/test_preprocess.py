import io
import pytest
from PIL import Image
from preprocess import prepare_image_2048


@pytest.mark.parametrize(
    "size,box",
    [
        ((400, 200), (0, 512, 2048, 1024)),
        ((100, 400), (768, 0, 512, 2048)),
        ((3, 7), (585, 0, 878, 2048)),
        ((101, 101), (0, 0, 2048, 2048)),
    ],
)
def test_geometry_matches_pixels(size, box):
    image, m = prepare_image_2048(Image.new("RGB", size, "red"))
    assert image.size == (2048, 2048)
    assert (
        tuple(m[k] for k in ("pad_left", "pad_top", "content_width", "content_height"))
        == box
    )
    x, y, w, h = box
    assert image.getpixel((x, y)) == (255, 0, 0)
    assert image.getpixel((x + w - 1, y + h - 1)) == (255, 0, 0)
    if x or y:
        assert image.getpixel((0, 0)) == (127, 127, 127)


def test_alpha_on_white():
    im = Image.new("RGBA", (12, 6), (0, 0, 0, 0))
    out, meta = prepare_image_2048(im)
    assert meta["has_alpha"] and out.getpixel((1024, 1024)) == (255, 255, 255)


def test_exif_first():
    im = Image.new("RGB", (40, 20), "blue")
    exif = im.getexif()
    exif[274] = 6
    img = io.BytesIO()
    im.save(img, "JPEG", exif=exif)
    img.seek(0)
    _, meta = prepare_image_2048(Image.open(img))
    assert (meta["orig_width"], meta["orig_height"]) == (20, 40)
