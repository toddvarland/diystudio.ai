"""Raster brand images for DIY Studio.

Needs Pillow, fontTools, and brotli. Reads the variable fonts already installed
under node_modules and writes public/favicon-32.png, public/apple-touch-icon.png,
public/favicon.ico, and public/og.png.
"""

from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
TMP = Path("/tmp/diystudio-fonts")
PAPER = (243, 239, 230)
INK = (28, 25, 22)
COPPER = (154, 61, 34)
SOFT = (60, 55, 47)

FRAUNCES = (
    ROOT
    / "node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2"
)
SANS = (
    ROOT
    / "node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2"
)


def static_font(source: Path, weight: float) -> Path:
    TMP.mkdir(parents=True, exist_ok=True)
    target = TMP / f"{source.stem}-{int(weight)}.ttf"
    if not target.exists():
        font = TTFont(source)
        instantiateVariableFont(font, {"wght": weight}, inplace=True)
        font.save(target)
    return target


def draw_mark(canvas: Image.Image, origin: tuple[int, int], size: int, fg, stem, bg=None) -> None:
    draw = ImageDraw.Draw(canvas)
    x, y = origin
    if bg is not None:
        draw.rounded_rectangle((x, y, x + size, y + size), radius=size * 0.22, fill=bg)
    inset = size * 0.09
    stroke = max(2, round(size * 0.065))
    draw.rounded_rectangle(
        (x + inset, y + inset, x + size - inset, y + size - inset),
        radius=size * 0.16,
        outline=fg,
        width=stroke,
    )
    radius = size * 0.145
    cx = x + size * 0.41
    cy = y + size * 0.50
    draw.ellipse(
        (cx - radius, cy - radius, cx + radius, cy + radius),
        outline=fg,
        width=stroke,
    )
    stem_x = x + size * 0.60
    cap = stroke / 2
    draw.line(
        (stem_x, y + size * 0.29 + cap, stem_x, y + size * 0.73 - cap),
        fill=stem,
        width=stroke,
    )


def icon(size: int) -> Image.Image:
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw_mark(image, (0, 0), size, PAPER, (227, 148, 106), INK)
    return image


def wrap(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, width: int) -> list[str]:
    lines: list[str] = []
    current = ""
    for word in text.split():
        trial = word if not current else f"{current} {word}"
        if draw.textlength(trial, font=font) <= width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def og_card(display: Path, sans: Path) -> Image.Image:
    image = Image.new("RGB", (1200, 630), PAPER)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 1200, 10), fill=INK)
    draw_mark(image, (72, 64), 72, INK, COPPER)
    kicker = ImageFont.truetype(sans, 22)
    title = ImageFont.truetype(display, 132)
    body = ImageFont.truetype(sans, 32)
    domain = ImageFont.truetype(sans, 26)
    draw.text((164, 84), "PROJECTS FOR OWNERS", font=kicker, fill=COPPER)
    draw.text((72, 176), "DIY", font=title, fill=INK)
    draw.text((72, 292), "Studio", font=title, fill=INK)
    draw.rectangle((72, 450, 220, 456), fill=COPPER)
    pitch = "Projects people built with AI tools, to control, repair, and extend the things they own."
    y = 480
    for line in wrap(draw, pitch, body, 980):
        draw.text((72, y), line, font=body, fill=SOFT)
        y += 42
    draw.text((72, 572), "diystudio.ai", font=domain, fill=INK)
    return image


def main() -> None:
    display = static_font(FRAUNCES, 560)
    sans = static_font(SANS, 560)
    icon(32).save(PUBLIC / "favicon-32.png")
    icon(180).save(PUBLIC / "apple-touch-icon.png")
    icon(32).save(PUBLIC / "favicon.ico", sizes=[(32, 32)])
    og_card(display, sans).save(PUBLIC / "og.png", optimize=True)
    print("wrote brand images")


if __name__ == "__main__":
    main()
