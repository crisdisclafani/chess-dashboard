#!/usr/bin/env python3
"""Generate PWA icons: a gold king on a night-blue tile."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "icons"


def lerp(a, b, t):
    return int(a + (b - a) * t)


def paint_background(img):
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            nx = (x / w - 0.5) * 2
            ny = (y / h - 0.2) * 2
            dist = min(1.4, (nx * nx * 0.7 + ny * ny) ** 0.5)
            t = min(1, dist / 1.15)
            r = lerp(28, 8, t)
            g = lerp(32, 10, t)
            b = lerp(48, 16, t)
            gx = x / w - 0.78
            gy = y / h - 0.12
            glow = max(0, 1 - ((gx * gx + gy * gy) ** 0.5) * 2.4)
            r = min(255, int(r + 170 * glow * 0.45))
            g = min(255, int(g + 140 * glow * 0.28))
            b = min(255, int(b + 60 * glow * 0.12))
            px[x, y] = (r, g, b, 255)


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def draw_king(draw, cx, cy, scale, fill):
    def X(x):
        return cx + x * scale

    def Y(y):
        return cy + y * scale

    draw.rounded_rectangle((X(-0.42), Y(0.34), X(0.42), Y(0.52)), radius=scale * 0.06, fill=fill)
    draw.polygon(
        [
            (X(-0.26), Y(0.36)),
            (X(-0.16), Y(0.02)),
            (X(0.16), Y(0.02)),
            (X(0.26), Y(0.36)),
        ],
        fill=fill,
    )
    draw.ellipse((X(-0.24), Y(-0.08), X(0.24), Y(0.12)), fill=fill)
    draw.ellipse((X(-0.13), Y(-0.30), X(0.13), Y(-0.06)), fill=fill)
    draw.rectangle((X(-0.045), Y(-0.56), X(0.045), Y(-0.26)), fill=fill)
    draw.rectangle((X(-0.13), Y(-0.48), X(0.13), Y(-0.40)), fill=fill)


def make(size, maskable=False):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    paint_background(img)
    if not maskable:
        img.putalpha(rounded_mask(size, int(size * 0.22)))
    draw = ImageDraw.Draw(img)
    gold = (228, 192, 122, 255)
    scale = size * (0.46 if maskable else 0.52)
    draw_king(draw, size / 2, size * 0.50, scale, gold)
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    make(192).save(OUT / "icon-192.png")
    make(512).save(OUT / "icon-512.png")
    make(180).save(OUT / "apple-touch-icon.png")
    make(512, maskable=True).save(OUT / "icon-maskable-512.png")
    print(f"icons in {OUT}")


if __name__ == "__main__":
    main()
