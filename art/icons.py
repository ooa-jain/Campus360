"""Makes the tab icon and app icons from the round JGi part of the logo:  python art/icons.py   (needs Pillow)"""
from pathlib import Path

from PIL import Image

public = Path(__file__).resolve().parents[1] / "frontend" / "public"
logo = Image.open(public / "art" / "logo.png").convert("RGBA").crop((0, 0, 338, 319))
mark = logo.crop(logo.getbbox())
out = public / "icons"
out.mkdir(exist_ok=True)


def icon(size: int, share: float, back=(0, 0, 0, 0)) -> Image.Image:
    """`share` is how much of the square the mark fills."""
    big = Image.new("RGBA", (size * 2, size * 2), back)
    k = size * 2 * share / max(mark.size)
    m = mark.resize((round(mark.width * k), round(mark.height * k)), Image.LANCZOS)
    big.alpha_composite(m, ((size * 2 - m.width) // 2, (size * 2 - m.height) // 2))
    return big.resize((size, size), Image.LANCZOS)


paper = (244, 242, 236, 255)
icon(96, 1).save(out / "tab.png", optimize=True)
icon(192, 1).save(out / "app-192.png", optimize=True)
icon(512, 1).save(out / "app-512.png", optimize=True)
icon(512, 0.72, paper).save(out / "app-maskable.png", optimize=True)   # Android cuts this one into its own shape
icon(180, 0.82, paper).convert("RGB").save(out / "apple.png", optimize=True)
icon(48, 1).save(public / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
