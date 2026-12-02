"""Tiles: stars (page ground), titlebar and rule (ordered dither), hazard (construction stripes).

Every tile repeats with no seam: the dither ramps are built so the right edge meets the left
edge, and the stars keep shapes away from the borders.
"""
from PIL import Image

from pal import bayer4, rgba, save, strip

# Stars on a 64x64 navy tile. (x, y, colour, shape). Shapes: '.' single, '+' plus, ':' dim pair.
# A plus is a centre pixel with four one pixel arms, all in the star's colour.
STARS_A = [
    (6, 5, 'P', '.'), (21, 11, 'C', '.'), (40, 3, 'S', '.'), (55, 14, 'P', '+'),
    (12, 26, 'S', '+'), (33, 22, 'P', '.'), (48, 33, 'C', '.'), (3, 44, 'C', '.'),
    (27, 41, 'P', '.'), (59, 49, 'S', '.'), (17, 56, 'P', '.'), (38, 58, 'C', '+'),
]
# Frame 2: four of the twinkles change. Two pluses shrink to dots, two dots grow to pluses.
STARS_B = [
    (6, 5, 'P', '.'), (21, 11, 'C', '+'), (40, 3, 'S', '.'), (55, 14, 'P', '.'),
    (12, 26, 'S', '+'), (33, 22, 'P', '.'), (48, 33, 'C', '.'), (3, 44, 'C', '.'),
    (27, 41, 'P', '+'), (59, 49, 'S', '.'), (17, 56, 'P', '.'), (38, 58, 'C', '.'),
]


def star_frame(stars):
    img = Image.new('RGBA', (64, 64), rgba('N'))
    for x, y, c, shape in stars:
        img.putpixel((x, y), rgba(c))
        if shape == '+':
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                img.putpixel(((x + dx) % 64, (y + dy) % 64), rgba(c))
    return img


def ramp(w, h, a, b, flat=8):
    """Ordered dither between colour a and colour b, left to right, tiling sideways.
    4x4 Bayer matrix. Solid a for 'flat' columns, dither up through all 16 levels, solid b for
    'flat' columns, dither back down. The right edge meets the left edge, so there is no seam."""
    m = bayer4()
    img = Image.new('RGBA', (w, h))
    run = (w - 2 * flat) // 2           # columns in each dithered run
    for x in range(w):
        if x < flat:
            level = 0
        elif x < flat + run:
            level = 1 + (x - flat) * 15 // run
        elif x < 2 * flat + run:
            level = 16
        else:
            level = 15 - (x - 2 * flat - run) * 15 // run
        for y in range(h):
            img.putpixel((x, y), rgba(b if m[y % 4][x % 4] < level else a))
    return img


HAZARD = """
SSSSNNNNSSSSNNNN
SSSNNNNSSSSNNNNS
SSNNNNSSSSNNNNSS
SNNNNSSSSNNNNSSS
NNNNSSSSNNNNSSSS
NNNSSSSNNNNSSSSN
NNSSSSNNNNSSSSNN
NSSSSNNNNSSSSNNN
SSSSNNNNSSSSNNNN
SSSNNNNSSSSNNNNS
SSNNNNSSSSNNNNSS
SNNNNSSSSNNNNSSS
NNNNSSSSNNNNSSSS
NNNSSSSNNNNSSSSN
NNSSSSNNNNSSSSNN
NSSSSNNNNSSSSNNN
"""


def build():
    from pal import draw
    out = [save('stars', strip([star_frame(STARS_A), star_frame(STARS_B)]))]
    out.append(save('titlebar', ramp(64, 2, 'R', 'L')))
    out.append(save('rule', ramp(64, 4, 'H', 'S')))
    out.append(save('hazard', draw(HAZARD.strip().split('\n'), 16, 16)))
    return out


if __name__ == '__main__':
    print('\n'.join(build()))
