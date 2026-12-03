#!/usr/bin/env python3
"""Dayhill: the light theme wallpaper, an original pixel landscape, 320x180.

  python3 tools/pixels/dayhill.py     # writes public/wallpaper/dayhill.png

One rounded green hill under a cobalt sky with white cumulus, painted at 320x180 so every art
pixel stays big when the page scales it up with image-rendering: pixelated. Nothing is traced
or sampled from any photograph; every shape below is a formula or a hand-placed number.

Layout. The interface covers the middle of the screen, so the detail sits near the side edges:
the big clouds hang off the left and right edges, the hill crest stands left of centre, and the
slope sweeps down to the right in front of three distant ridges. The horizon is at about 40% of
the height. Light comes from the upper left.

Palette. The wallpaper has its own small landscape palette (PAL below). It does not use or
change the sprite and interface colours in pal.py.

Texture is in clusters, not all over: grass tufts gather in a few patches and get bigger
towards the bottom, hill bands meet in a narrow 2x2 block dither, and ridge rims wobble in
2x2 clumps. The output is the same on every run (no random module, a fixed integer hash).
"""
import math
import os

from PIL import Image

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'wallpaper', 'dayhill.png')
W, H = 320, 180
HORIZON = 72  # 40% of 180

PAL = {
    # sky, top (cobalt) to horizon (pale)
    'sky0': '#1A44AE', 'sky1': '#2557BF', 'sky2': '#326CCF', 'sky3': '#4785DC',
    'sky4': '#66A0E8', 'sky5': '#93C1F1',
    # clouds, lit to shaded
    'cl0': '#FFFFFF', 'cl1': '#E6EFFA', 'cl2': '#C3D5EE', 'cl3': '#97B0DC',
    # far haze ridge
    'far0': '#8CC0A4', 'far1': '#74AC90',
    # middle ridges
    'mid0': '#7EBD52', 'mid1': '#63A645', 'mid2': '#4C8E3A',
    # the hill, sunlit rim to deep foreground
    'g0': '#CBEA5E', 'g1': '#9DD33C', 'g2': '#74BC2E', 'g3': '#55A325', 'g4': '#3C881D',
    'g5': '#286A16',
}
RGB = {k: tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) for k, v in PAL.items()}
SKY = ['sky0', 'sky1', 'sky2', 'sky3', 'sky4', 'sky5']
CLOUD = ['cl0', 'cl1', 'cl2', 'cl3']
HILL = ['g1', 'g2', 'g3', 'g4', 'g5']
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


# ---------------------------------------------------------------- deterministic noise

def hash01(x, y, seed):
    """Integer hash of a lattice point to 0..1. Same answer on every machine and run."""
    n = (x * 374761393 + y * 668265263 + seed * 982451653) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def smooth(t):
    t = 0.0 if t < 0 else 1.0 if t > 1 else t
    return t * t * (3 - 2 * t)


def vnoise(x, y, cell, seed):
    """Smooth value noise, -1..1, features about 'cell' pixels across."""
    fx, fy = x / cell, y / cell
    ix, iy = math.floor(fx), math.floor(fy)
    tx, ty = smooth(fx - ix), smooth(fy - iy)
    a = hash01(ix, iy, seed)
    b = hash01(ix + 1, iy, seed)
    c = hash01(ix, iy + 1, seed)
    d = hash01(ix + 1, iy + 1, seed)
    top = a + (b - a) * tx
    bot = c + (d - c) * tx
    return (top + (bot - top) * ty) * 2 - 1


def clump(x, y, seed):
    """Blocky noise for band edges: 2x2 pixel clumps, so edges wobble in chunks, not grains."""
    return hash01(x // 2, y // 2, seed) * 2 - 1


# ---------------------------------------------------------------- shapes

def main_top(x):
    """Top edge of the big hill. Crest left of centre, short rounded fall to the left edge,
    a long sweep down to the right that is still falling when it leaves the frame."""
    cx, cy = 92, 59
    if x <= cx:
        u = (cx - x) / cx
        return cy + 27 * u ** 1.7
    u = min(1.25, (x - cx) / 236)
    return cy + 66 * u ** 1.75 * (2.1 - 1.1 * u)


def bump(x, at, half, height):
    """A rounded swell: height at 'at', zero 'half' pixels either side."""
    t = abs(x - at) / half
    return 0.0 if t >= 1 else height * math.cos(t * math.pi / 2) ** 2


def far_top(x):
    """The palest, furthest ridge: long and low, just over the horizon line."""
    return (HORIZON + 3 - bump(x, 18, 46, 4) - bump(x, 120, 70, 3) - bump(x, 214, 52, 5)
            - bump(x, 292, 44, 7) - bump(x, 336, 30, 3))


def ridge_a_top(x):
    """Middle ridge, right half."""
    return 84 - bump(x, 200, 54, 4) - bump(x, 262, 48, 7) - bump(x, 318, 30, 3)


def ridge_b_top(x):
    """Nearest ridge, behind the hill's lower right slope."""
    return 98 - bump(x, 238, 40, 3) - bump(x, 300, 46, 6)


def fore_top(x):
    """A low foreground swell in the bottom right corner, in front of the main hill."""
    return 184 - bump(x, 336, 118, 34)


# Clouds: each is (puffs, base). A puff is (centre x, centre y, radius). The base is the flat
# underside. Big masses hang off the left and right edges; small ones sit near the horizon.
CLOUDS = [
    # big cumulus, top left, cut by the left edge: a tall head, lower lobes trailing right
    ([(-4, 30, 15), (8, 20, 13), (24, 13, 13), (38, 17, 11), (50, 24, 10), (62, 31, 8), (72, 36, 6),
      (16, 33, 13), (36, 33, 11), (54, 37, 8), (2, 40, 10)], 44),
    # its loose trailing wisp
    ([(86, 33, 4), (93, 31, 5), (100, 34, 3)], 36),
    # big cumulus, right, cut by the right edge, the head nearer the edge
    ([(244, 42, 6), (254, 36, 9), (266, 29, 11), (281, 22, 13), (298, 16, 14), (314, 20, 14),
      (330, 28, 13), (270, 41, 9), (288, 38, 11), (306, 38, 11), (322, 41, 9)], 48),
    # a small one above the right mass
    ([(222, 11, 4), (229, 9, 5), (236, 12, 3)], 14),
    # small, low, near the horizon on the right, half behind the ridges
    ([(198, 63, 4), (205, 60, 5), (213, 63, 4)], 66),
    # small low one on the left, peeking over the hill shoulder
    ([(5, 64, 4), (12, 61, 5), (19, 64, 3)], 67),
]


def cloud_tones(puffs, base):
    """Paint one cloud. Puffs are flattened spheres drawn back to front (higher puffs first, so
    lower lobes overlap them), each lit from the upper left on its own sphere. That gives every
    lobe a bright crown and a shaded lower right, and a bright rim where a front lobe crosses
    the shade of the lobe behind it. The underside is cut flat at 'base' with a shade band.
    Returns {(x, y): tone}, tone 0 (white) .. 3 (deep shade)."""
    lx, ly, lz = -0.45, -0.70, 0.55
    ln = math.sqrt(lx * lx + ly * ly + lz * lz)
    lx, ly, lz = lx / ln, ly / ln, lz / ln
    size = max(r for _, _, r in puffs)
    top = min(cy - r for _, cy, r in puffs)
    out = {}
    for cx, cy, r in sorted(puffs, key=lambda p: p[1] + 0.3 * p[2]):
        for y in range(int(cy - r) - 1, min(base, int(cy + r)) + 1):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                dx = (x + 0.5 - cx) / r
                dy = (y + 0.5 - cy) * 1.15 / r
                q = 1 - dx * dx - dy * dy
                if q <= 0:
                    continue
                lit = dx * lx + dy * ly + math.sqrt(q) * lz
                under = max(0.0, (y - (base - size * 0.5)) / (size * 0.5))
                high = 1 - (y - top) / (base - top)   # sun-facing tops of the mass glow
                v = lit + 0.22 * high - 0.45 * under + 0.05 * clump(x, y, 7)
                tone = 0 if v > 0.62 else 1 if v > 0.36 else 2 if v > 0.10 else 3
                if base - y < 1:
                    tone = max(tone, 2)
                out[(x, y)] = tone
    # close pinholes between lobes: an empty cell with cloud above and below it is cloud
    for (x, y) in list(out):
        for yy in range(y + 2, y + 6):
            if (x, yy) in out:
                for fill in range(y + 1, yy):
                    out.setdefault((x, fill), 2)
                break
    return out


# Cloud shadows lying on the hill: (centre x, centre y, half width, half height).
SHADOWS = [(30, 150, 58, 16), (276, 120, 30, 6)]


def in_shadow(x, y):
    for cx, cy, rx, ry in SHADOWS:
        d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
        d += 0.55 * vnoise(x, y * 2, 16, 21) + 0.2 * vnoise(x, y, 5, 22)
        if d < 1:
            return True
    return False


# ---------------------------------------------------------------- painting

def paint():
    grid = [[None] * W for _ in range(H)]

    # sky: six bands, each joined to the next by a short ordered dither in 2x1 dashes
    for y in range(H):
        t = (min(y, HORIZON + 8) / (HORIZON + 8)) ** 1.25 * (len(SKY) - 1)
        i = int(t)
        f = t - i
        for x in range(W):
            k = i
            zone = 0.45
            if i < len(SKY) - 1 and f > 1 - zone:
                p = (f - (1 - zone)) / zone
                if p * 16 > BAYER[y % 4][(x // 2) % 4] + 0.5:
                    k = i + 1
            grid[y][x] = SKY[k]

    # clouds
    for puffs, base in CLOUDS:
        for (x, y), t in cloud_tones(puffs, base).items():
            if 0 <= x < W and 0 <= y < H:
                grid[y][x] = CLOUD[t]

    # far haze ridge
    for x in range(W):
        top = far_top(x)
        for y in range(int(top + 0.5), H):
            grid[y][x] = 'far0' if y - top < 2 else 'far1'

    # two middle ridges, each with a lit rim and a darker foot where the next one stands in front
    for top_of, front_of in ((ridge_a_top, ridge_b_top), (ridge_b_top, main_top)):
        for x in range(W):
            top = top_of(x)
            front = front_of(x)
            for y in range(int(top + 0.5), H):
                d = y - top
                if d < 1.5 + 0.8 * clump(x, y, 3):
                    c = 'mid0'
                elif front - y < 3 + 1.5 * clump(x, y, 5):
                    c = 'mid2'
                else:
                    c = 'mid1'
                grid[y][x] = c

    # the hill: a smooth light value, cut into five bands. Near each band edge the two colours
    # mix in a 2x2 block dither, so the steps read as soft rolls of ground, not as grain.
    for x in range(W):
        top = main_top(x)
        slope = main_top(x + 1) - main_top(x - 1)
        ftop = fore_top(x)
        for y in range(int(top + 0.5), H):
            d = y - top
            if d < (1.5 if slope < 0.5 else 0.8):
                grid[y][x] = 'g0'
                continue
            fd = y - ftop
            if fd >= 0:
                if fd < 1.5:
                    grid[y][x] = 'g0' if x < 300 else 'g1'
                    continue
                v = 0.74 - 0.34 * min(1.0, fd / 30) - 0.06 * smooth((x - 250) / 70)
                v += 0.04 * vnoise(x, y, 18, 15)
            else:
                v = 0.86 - 0.48 * min(1.0, d / 110) ** 0.85
                v += 0.08 * math.exp(-d / 8)              # sunlit shoulder under the rim
                v -= 0.10 * smooth((x - 110) / 220)        # the right slope turns from the light
                v -= 0.08 * smooth((94 - x) / 94) * min(1.0, d / 40)   # the left flank too
                v += 0.04 * vnoise(x, y * 1.6, 34, 11)     # slow rolls in the ground
                if -12 < fd < 0:
                    v -= 0.12 * (1 + fd / 12)              # dip behind the foreground swell
            if in_shadow(x, y):
                v -= 0.15
            grid[y][x] = HILL[band(v, x, y)]

    tufts(grid)
    return grid


CUTS = [0.70, 0.56, 0.43, 0.30]


def band(v, x, y):
    """Light value to a hill band, with a narrow 2x2 block dither across each cut."""
    k = sum(1 for c in CUTS if v <= c)
    for i, c in enumerate(CUTS):
        if abs(v - c) < 0.022:
            frac = (v - (c - 0.022)) / 0.044               # 0 below the cut, 1 above it
            k = i if frac * 4 > BAYER[(y // 2) % 2 * 2][(x // 2) % 2 * 2] / 4 + 0.5 else i + 1
            break
    return k


# Grass tuft clusters: (centre x, centre y, radius). Kept near the side edges, where the
# interface leaves the ground on show.
TUFT_PATCHES = [(16, 100, 20), (50, 126, 22), (22, 166, 26), (88, 168, 18), (126, 150, 14),
                (230, 160, 18), (290, 150, 22), (306, 174, 18), (264, 114, 14), (182, 174, 12),
                (150, 108, 12)]


def tufts(grid):
    """Grass tufts in a few patches (TUFT_PATCHES, edges broken up by noise). Each tuft is
    drawn in the next darker band than the ground under it, with a lit blade in the next
    lighter band; a nick near the crest, a V lower down, a bigger V near the bottom."""
    order = ['g0'] + HILL
    placed = []
    for y in range(H - 1, HORIZON, -1):
        for x in range(W):
            c = grid[y][x]
            if c not in HILL:
                continue
            inside = -1.0
            for cx, cy, r in TUFT_PATCHES:
                q = 1 - ((x - cx) ** 2 + ((y - cy) * 1.6) ** 2) / (r * r)
                inside = max(inside, q)
            inside += 0.3 * vnoise(x, y, 6, 33)
            if inside <= 0.0:
                continue
            if hash01(x, y, 41) > 0.03 + 0.12 * inside:
                continue
            if any(abs(x - px) < 5 and abs(y - py) < 4 for px, py in placed[-120:]):
                continue
            placed.append((x, y))
            i = order.index(c)
            dark = order[min(len(order) - 1, i + 1)]
            lite = order[max(0, i - 1)]
            depth = (y - HORIZON) / (H - HORIZON)
            if depth > 0.6:     # a V of two long blades and a short middle one, lit on the left
                marks = [(0, 0, dark), (-1, -1, dark), (1, -1, dark), (0, -1, dark),
                         (-2, -2, lite), (2, -2, dark)]
            elif depth > 0.35:  # a small V
                marks = [(0, 0, dark), (-1, -1, lite), (1, -1, dark)]
            else:               # a nick
                marks = [(0, 0, dark), (0, -1, lite)]
            for dx, dy, col in marks:
                px, py = x + dx, y + dy
                if 0 <= px < W and 0 <= py < H and grid[py][px] in HILL:
                    grid[py][px] = col


def build():
    """Paint and write an indexed PNG: one palette entry per landscape colour."""
    grid = paint()
    keys = list(PAL)
    img = Image.new('P', (W, H))
    img.putpalette([v for k in keys for v in RGB[k]])
    img.putdata([keys.index(c) for row in grid for c in row])
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    img.save(OUT, optimize=True)
    return OUT


if __name__ == '__main__':
    path = build()
    used = Image.open(path).convert('RGB').getcolors(64)
    print('wrote', os.path.relpath(path, ROOT), f'{W}x{H}', f'{len(used)} colours')
