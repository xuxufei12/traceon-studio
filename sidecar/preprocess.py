from PIL import Image, ImageOps

SIZE = 2048


def prepare_image_2048(image: Image.Image) -> tuple[Image.Image, dict]:
    oriented = ImageOps.exif_transpose(image)
    w, h = oriented.size
    alpha = oriented.mode in ("RGBA", "LA", "PA") or "transparency" in oriented.info
    if alpha:
        rgba = oriented.convert("RGBA")
        rgb = Image.new("RGB", rgba.size, "white")
        rgb.paste(rgba, mask=rgba.getchannel("A"))
    else:
        rgb = oriented.convert("RGB")
    # Use the exact same rounded pixel bounds for compositing and for the inverse map.
    ratio = SIZE / max(w, h)
    width, height = max(1, round(w * ratio)), max(1, round(h * ratio))
    left, top = (SIZE - width) // 2, (SIZE - height) // 2
    canvas = Image.new("RGB", (SIZE, SIZE), (127, 127, 127))
    canvas.paste(rgb.resize((width, height), Image.Resampling.BICUBIC), (left, top))
    return canvas, dict(
        orig_width=w,
        orig_height=h,
        canvas_size=SIZE,
        pad_left=left,
        pad_top=top,
        content_width=width,
        content_height=height,
        has_alpha=alpha,
    )
