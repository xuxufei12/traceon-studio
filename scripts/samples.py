"""Render the three original, offline bitmap samples supplied with the studio."""

from pathlib import Path
from math import sin
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parents[1] / "apps/desktop/public/samples"
root.mkdir(exist_ok=True, parents=True)
W, H = 800, 480


def font(n):
    for f in (
        "C:/Windows/Fonts/arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "DejaVuSans.ttf",
    ):
        try:
            return ImageFont.truetype(f, n)
        except OSError:
            pass
    return ImageFont.load_default(size=n)


def save(im, name):
    im.save(root / (name + ".png"), optimize=True)


im = Image.new("RGB", (W, H), "#ffead2")
d = ImageDraw.Draw(im)
d.ellipse((487, 55, 670, 238), fill="#f66c49")
d.polygon(
    [
        (0, 306),
        (153, 202),
        (231, 235),
        (363, 90),
        (493, 219),
        (595, 166),
        (800, 285),
        (800, 480),
        (0, 480),
    ],
    fill="#eda982",
)
d.polygon([(105, 260), (363, 90), (293, 236), (266, 214), (220, 276)], fill="#d68169")
d.polygon(
    [
        (0, 383),
        (108, 288),
        (205, 316),
        (336, 213),
        (467, 299),
        (633, 180),
        (800, 276),
        (800, 480),
        (0, 480),
    ],
    fill="#c77565",
)
d.polygon(
    [
        (0, 327),
        (106, 258),
        (226, 335),
        (317, 308),
        (470, 398),
        (630, 276),
        (800, 324),
        (800, 480),
        (0, 480),
    ],
    fill="#a05760",
)
d.polygon(
    [
        (0, 372),
        (144, 350),
        (238, 391),
        (383, 364),
        (506, 407),
        (652, 350),
        (800, 364),
        (800, 480),
        (0, 480),
    ],
    fill="#643e52",
)
for i in range(6):
    points = [
        (x, 404 + i * 14 + 10 * sin(x / 68 + i * 0.16) + 9 * sin(x / 181))
        for x in range(0, 805, 4)
    ]
    d.line(points, fill="#825365", width=2)
save(im, "ridge")
im = Image.new("RGB", (W, H), "#252527")
d = ImageDraw.Draw(im)
d.text((79, 69), "Tide / 24 h", font=font(36), fill="#f5f5f7")
d.text((618, 80), "+1.42 m", font=font(22), fill="#a5cfff")
for y in (154, 212, 270, 328):
    d.line((81, y, 717, y), fill="#414144", width=2)
wave = [
    (x, 245 - 64 * sin((x - 76) / 92) - 20 * sin(x / 39)) for x in range(82, 718, 3)
]
d.polygon([*wave, (716, 346), (82, 346)], fill="#254988")
d.line(wave, fill="#6ab5ff", width=5)
d.ellipse(
    (wave[105][0] - 6, wave[105][1] - 6, wave[105][0] + 6, wave[105][1] + 6),
    fill="#ffffff",
)
for x, t in [(80, "00:00"), (260, "06:00"), (447, "12:00"), (623, "18:00")]:
    d.text((x, 361), t, font=font(18), fill="#b0b0b4")
save(im, "tide")
im = Image.new("RGB", (W, H), "#f4f0fb")
d = ImageDraw.Draw(im)
for x in range(12, W, 28):
    for y in range(12, H, 28):
        d.ellipse((x, y, x + 2, y + 2), fill="#d7cfe1")
for ys in (132, 348):
    d.line([(177, 240), (248, 240), (248, ys), (363, ys)], fill="#5d526b", width=6)
    d.polygon([(352, ys - 10), (369, ys), (352, ys + 10)], fill="#5d526b")
    d.line([(470, ys), (550, ys), (550, 240), (625, 240)], fill="#5d526b", width=6)
d.ellipse((58, 179, 179, 300), fill="#7c66a1")
d.ellipse((90, 211, 147, 268), outline="#ebe1ff", width=8)
for y, color in [(75, "#f6c99d"), (291, "#cbb8e9")]:
    d.rounded_rectangle(
        (366, y, 473, y + 113), radius=12, fill=color, outline="#5d526b", width=5
    )
    for k in range(3):
        d.line(
            (390, y + 35 + k * 17, 448 - k * 8, y + 35 + k * 17),
            fill="#5d526b",
            width=4,
        )
d.polygon(
    [(617, 240), (679, 177), (741, 240), (679, 303)],
    fill="#9a82be",
    outline="#5d526b",
    width=5,
)
d.line([(656, 240), (672, 256), (705, 221)], fill="#fff2d1", width=7)
save(im, "flow")
