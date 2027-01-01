"""Generate the ClassToolbox app icon (PNG + multi-resolution ICO)."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont


ROOT = Path(__file__).resolve().parents[1]
SCALE = 4
SIZE = 1024


def sc(value: float) -> int:
    return int(round(value * SCALE))


def font(size: int) -> ImageFont.FreeTypeFont:
    candidates = [
        Path(r"C:\Windows\Fonts\msyhbd.ttc"),
        Path(r"C:\Windows\Fonts\simhei.ttf"),
        Path(r"C:\Windows\Fonts\msyh.ttc"),
    ]
    for candidate in candidates:
        if candidate.exists():
            return ImageFont.truetype(str(candidate), sc(size))
    raise FileNotFoundError("No Chinese font found for icon generation")


def rounded_mask(size: int, inset: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((inset, inset, size - inset, size - inset), radius=radius, fill=255)
    return mask


def main() -> None:
    size = SIZE * SCALE

    # Deep teal-blue rounded square with a soft diagonal gradient.
    gradient = Image.new("RGB", (size, size))
    pixels = gradient.load()
    top_left = (40, 86, 106)
    bottom_right = (16, 37, 51)
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size)
            pixels[x, y] = (
                int(top_left[0] * (1 - t) + bottom_right[0] * t),
                int(top_left[1] * (1 - t) + bottom_right[1] * t),
                int(top_left[2] * (1 - t) + bottom_right[2] * t),
            )
    base = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    base.paste(gradient, (0, 0), rounded_mask(size, sc(28), sc(220)))

    # Gentle light blooms behind the calendar sheet.
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse((sc(540), sc(-170), sc(1160), sc(450)), fill=(240, 150, 90, 70))
    glow_draw.ellipse((sc(-250), sc(620), sc(360), sc(1230)), fill=(110, 187, 177, 58))
    glow = glow.filter(ImageFilter.GaussianBlur(sc(82)))
    base = Image.alpha_composite(base, Image.composite(glow, Image.new("RGBA", (size, size)), rounded_mask(size, sc(28), sc(220))))

    # Calendar page shadow.
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((sc(204), sc(188), sc(824), sc(860)), radius=sc(122), fill=(5, 18, 23, 118))
    shadow = shadow.filter(ImageFilter.GaussianBlur(sc(28)))
    base = Image.alpha_composite(base, shadow)

    # Cream calendar page.
    page_mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(page_mask).rounded_rectangle((sc(212), sc(168), sc(812), sc(842)), radius=sc(118), fill=255)
    page = Image.new("RGBA", (size, size), (255, 248, 232, 255))
    page_draw = ImageDraw.Draw(page)
    # Warm orange header band, clipped by the page mask.
    header = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    header_draw = ImageDraw.Draw(header)
    header_draw.rectangle((sc(180), sc(140), sc(844), sc(326)), fill=(231, 113, 68, 255))
    header_draw.ellipse((sc(664), sc(133), sc(886), sc(355)), fill=(244, 175, 103, 255))
    header_draw.rectangle((sc(180), sc(188), sc(844), sc(326)), fill=(231, 113, 68, 255))
    header_alpha = Image.new("L", (size, size), 0)
    ImageDraw.Draw(header_alpha).rectangle((0, 0, size, sc(326)), fill=255)
    clipped_header = Image.composite(header, Image.new("RGBA", (size, size), (0, 0, 0, 0)), Image.composite(page_mask, Image.new("L", (size, size), 0), header_alpha))
    page = Image.alpha_composite(page, clipped_header)
    page_draw = ImageDraw.Draw(page)

    # Two binder rings.
    for cx in (394, 630):
        page_draw.rounded_rectangle((sc(cx - 24), sc(112), sc(cx + 24), sc(232)), radius=sc(24), fill=(255, 246, 226, 255))
        page_draw.rounded_rectangle((sc(cx - 24), sc(112), sc(cx + 24), sc(232)), radius=sc(24), outline=(18, 44, 55, 255), width=sc(12))

    # Big class character.
    glyph_font = font(330)
    glyph = "班"
    box = page_draw.textbbox((0, 0), glyph, font=glyph_font)
    glyph_w = box[2] - box[0]
    glyph_h = box[3] - box[1]
    gx = (sc(212) + sc(812) - glyph_w) // 2 - box[0]
    gy = sc(530) - glyph_h // 2 - box[1]
    page_draw.text((gx, gy), glyph, font=glyph_font, fill=(30, 50, 59, 255))

    # Small orange underline accent.
    page_draw.rounded_rectangle((sc(438), sc(715), sc(586), sc(733)), radius=sc(9), fill=(231, 113, 68, 255))

    page = Image.composite(page, Image.new("RGBA", (size, size), (0, 0, 0, 0)), page_mask)
    base = Image.alpha_composite(base, page)

    # Re-apply the outer rounded-square clipping and downsample cleanly.
    final_mask = rounded_mask(size, sc(28), sc(220))
    base.putalpha(Image.composite(base.getchannel("A"), Image.new("L", (size, size), 0), final_mask))
    final = base.resize((SIZE, SIZE), Image.Resampling.LANCZOS)

    assets = ROOT / "src" / "assets"
    assets.mkdir(parents=True, exist_ok=True)
    final.resize((512, 512), Image.Resampling.LANCZOS).save(assets / "icon.png")
    final.resize((180, 180), Image.Resampling.LANCZOS).save(assets / "apple-touch-icon.png")
    desktop = ROOT / "desktop"
    desktop.mkdir(parents=True, exist_ok=True)
    final.save(
        desktop / "app.ico",
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)],
    )
    (ROOT / "tools" / "icon-preview.png").write_bytes((assets / "icon.png").read_bytes())
    print("icon generated:", assets / "icon.png", desktop / "app.ico")


if __name__ == "__main__":
    main()
