from pathlib import Path
from PIL import Image, ImageDraw

p = Path(__file__).resolve().parents[1] / "apps/desktop/src-tauri/icons"
p.mkdir(exist_ok=True)
im = Image.new("RGBA", (1024, 1024))
d = ImageDraw.Draw(im)
d.rounded_rectangle((8, 8, 1016, 1016), radius=228, fill="#0A84FF")
d.polygon(
    [(156, 437), (417, 198), (864, 198), (728, 341), (474, 341), (295, 511)],
    fill="#FFFFFF",
)
d.polygon([(420, 405), (690, 405), (398, 819), (219, 819)], fill="#FFFFFF")
d.polygon([(694, 473), (862, 473), (617, 817), (451, 817)], fill="#FFFFFF")
for size, name in [(32, "32x32"), (128, "128x128"), (256, "128x128@2x")]:
    im.resize((size, size), Image.Resampling.LANCZOS).save(p / (name + ".png"))
im.save(
    p / "icon.ico",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
im.save(p / "icon.icns")
