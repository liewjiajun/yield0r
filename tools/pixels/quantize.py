#!/usr/bin/env python3
"""Bring an outside picture into the yield0r pixel system.

  python3 tools/pixels/quantize.py <in> <out.png> --w 160 --h 100 [--keep-alpha]

Shrinks with nearest sampling (no smoothing), then maps every pixel to the 16 colour palette
with a 4x4 ordered (Bayer) dither. No error diffusion, so flat areas stay calm and the pattern
is the same regular cross-hatch as the titlebar and rule tiles. Alpha is cut to 0 or 255.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from PIL import Image  # noqa: E402

from pal import HEX, bayer4  # noqa: E402

COLOURS = [tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in HEX.values()]
SPREAD = 51  # one web-safe step: the dither nudges each pixel by up to half a step either way


def nearest(c):
    return min(COLOURS, key=lambda p: (p[0] - c[0]) ** 2 * 3 + (p[1] - c[1]) ** 2 * 4
               + (p[2] - c[2]) ** 2 * 2)


def quantize(img, w, h, keep_alpha=False):
    img = img.convert('RGBA').resize((w, h), Image.NEAREST)
    m = bayer4()
    out = Image.new('RGBA', (w, h))
    cache = {}
    for y in range(h):
        for x in range(w):
            r, g, b, a = img.getpixel((x, y))
            if keep_alpha and a < 128:
                out.putpixel((x, y), (0, 0, 0, 0))
                continue
            t = (m[y % 4][x % 4] + 0.5) / 16 - 0.5
            key = tuple(max(0, min(255, int(v + t * SPREAD))) for v in (r, g, b))
            if key not in cache:
                cache[key] = nearest(key)
            out.putpixel((x, y), cache[key] + (255,))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[1])
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--w', type=int, required=True)
    ap.add_argument('--h', type=int, required=True)
    ap.add_argument('--keep-alpha', action='store_true', help='keep see-through areas (cut at 50%)')
    a = ap.parse_args()
    quantize(Image.open(a.src), a.w, a.h, a.keep_alpha).save(a.dst, optimize=True)
    print(a.dst, f'{a.w}x{a.h}')


if __name__ == '__main__':
    main()
