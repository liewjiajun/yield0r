"""Build public/wojak/yielding.png: the "ahhh im yieldinggggg" face, 96 by 96 art pixels.

The source drawing (tools/pixels/src/wojak-yielding.png, 1024 square, flat teal ground) was made with an image
model on 10 Dec 2026 in the usual MS Paint Wojak style. This script cuts it to a 96 grid and snaps every
pixel to one of four colours, so the result is plain pixel art and the same every time it is built.

  python3 tools/pixels/wojak.py
"""
import os

from PIL import Image

HERE = os.path.dirname(__file__)
SRC = os.path.join(HERE, 'src', 'wojak-yielding.png')
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'public', 'wojak', 'yielding.png'))

SIZE = 96
NAVY = (0, 0, 51)        # the line
WHITE = (255, 255, 255)  # the face
CYAN = (0, 204, 255)     # the tears
TEAL = (0, 153, 153)     # the ground, the light desktop's teal, so the face reads on any window


def build():
    src = Image.open(SRC).convert('RGB')
    cell = src.width // SIZE
    px = src.load()
    ground = px[8, 8]
    out = Image.new('RGB', (SIZE, SIZE), TEAL)
    for y in range(SIZE):
        for x in range(SIZE):
            dark = blue = back = 0
            for yy in range(y * cell, (y + 1) * cell):
                for xx in range(x * cell, (x + 1) * cell):
                    r, g, b = px[xx, yy]
                    if abs(r - ground[0]) + abs(g - ground[1]) + abs(b - ground[2]) < 70:
                        back += 1
                    elif r + g + b < 200:
                        dark += 1
                    elif b > 200 and r < 120:
                        blue += 1
            n = cell * cell
            if dark >= 0.22 * n:
                out.putpixel((x, y), NAVY)
            elif blue >= 0.30 * n:
                out.putpixel((x, y), CYAN)
            elif back <= 0.5 * n:
                out.putpixel((x, y), WHITE)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    out.save(OUT, optimize=True)
    return out


if __name__ == '__main__':
    im = build()
    print(OUT, im.size, sorted(c for _, c in im.getcolors()))
