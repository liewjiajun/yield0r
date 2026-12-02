"""Shared palette and helpers for every yield0r sprite.

Pixel maps are rows of characters. One character is one art pixel.
Several frames can sit side by side on the same lines, split by a space.

  .  transparent      N navy   D deep   R royal  L link   C cyan
  G  lime   g green   S sun    H hot    r red    B blood  P paper
  Y  grey   W white   M shade  K coal
"""
import json
import os

from PIL import Image

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
PX = os.path.join(ROOT, 'public', 'px')
SPEC = {k: v for k, v in json.load(open(os.path.join(ROOT, 'src', 'lib', 'sprites.json'))).items()
        if not k.startswith('_')}

HEX = {
    'N': '#000033', 'D': '#000066', 'R': '#000099', 'L': '#0000CC',
    'C': '#00CCFF', 'G': '#00FF66', 'g': '#006600', 'S': '#FFCC00',
    'H': '#FF0099', 'r': '#FF3333', 'B': '#990000', 'P': '#FFFFCC',
    'Y': '#CCCCCC', 'W': '#FFFFFF', 'M': '#666666', 'K': '#333333',
}
CLEAR = (0, 0, 0, 0)


def rgba(key):
    """Palette letter to an opaque RGBA tuple ('.' is transparent)."""
    if key == '.':
        return CLEAR
    h = HEX[key]
    return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), 255)


def frames(block):
    """Text block with frames side by side -> list of frames (lists of row strings)."""
    lines = [ln.strip() for ln in block.strip('\n').split('\n') if ln.strip()]
    cols = [ln.split() for ln in lines]
    n = len(cols[0])
    for i, c in enumerate(cols):
        if len(c) != n:
            raise ValueError(f'line {i} has {len(c)} frames, expected {n}: {lines[i]}')
    return [[c[f] for c in cols] for f in range(n)]


def draw(rows, w=None, h=None, keys=None, img=None, at=(0, 0)):
    """Paint a pixel map. keys maps extra characters to palette letters.
    Paints onto img at offset 'at' if given (transparent cells are skipped)."""
    keys = keys or {}
    w = w or max(len(r) for r in rows)
    h = h or len(rows)
    if img is None:
        img = Image.new('RGBA', (w, h), CLEAR)
        if len(rows) != h or any(len(r) != w for r in rows):
            raise ValueError(f'map is {max(len(r) for r in rows)}x{len(rows)}, want {w}x{h}')
    ox, oy = at
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            ch = keys.get(ch, ch)
            if ch == '.':
                continue
            px, py = ox + x, oy + y
            if 0 <= px < img.width and 0 <= py < img.height:
                img.putpixel((px, py), rgba(ch))
    return img


def lit(rows, face, hi='W', lo='M', line='N', keys=None):
    """Light a hand-drawn silhouette from the top left, the same way on every sprite.
    '#' is body: a cell with empty space above or to its left gets hi, a cell with empty space
    below or to its right gets lo, a cell with both stays face. Any empty cell touching the
    body side-on becomes the outline (so corners come out as a single pixel cut).
    Other letters are painted as they are (after keys) and count as body."""
    keys = keys or {}
    h, w = len(rows), len(rows[0])

    def solid(x, y):
        return 0 <= x < w and 0 <= y < h and rows[y][x] != '.'
    out = []
    for y in range(h):
        s = ''
        for x in range(w):
            ch = rows[y][x]
            if ch == '.':
                near = any(solid(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                s += line if near else '.'
            elif ch == '#':
                up = not solid(x, y - 1) or not solid(x - 1, y)
                dn = not solid(x, y + 1) or not solid(x + 1, y)
                s += hi if up and not dn else lo if dn and not up else face
            else:
                s += keys.get(ch, ch)
        out.append(s)
    return out


def overlay(rows, top, at=(0, 0)):
    """Lay a small hand-drawn map over a bigger one (text level); '.' in top lets rows show."""
    rows = list(rows)
    ox, oy = at
    for y, t in enumerate(top):
        r = list(rows[oy + y])
        for x, ch in enumerate(t):
            if ch != '.':
                r[ox + x] = ch
        rows[oy + y] = ''.join(r)
    return rows


def drop(rows, ink='p', shadow='n'):
    """Add a 1 pixel drop shadow down and right of every ink cell (text level)."""
    h, w = len(rows), len(rows[0])
    out = [list(r) for r in rows]
    for y in range(h - 1):
        for x in range(w - 1):
            if rows[y][x] == ink and rows[y + 1][x + 1] != ink:
                out[y + 1][x + 1] = shadow
    return [''.join(r) for r in out]


def transpose(rows):
    """Mirror a map across its top-left to bottom-right diagonal. Light from the top left
    stays on the top left, so a lit map stays correctly lit."""
    return [''.join(r[x] for r in rows) for x in range(len(rows[0]))]


def rows_of(block):
    """One map from a text block, edges trimmed, all rows checked to be the same width."""
    rows = [ln.strip() for ln in block.strip('\n').split('\n') if ln.strip()]
    if len({len(r) for r in rows}) != 1:
        raise ValueError(f'ragged map: widths {sorted({len(r) for r in rows})}')
    return rows


def recolour(img, swap):
    """Swap palette colours, e.g. {'S': 'H', 'H': 'S'}."""
    table = {rgba(a): rgba(b) for a, b in swap.items()}
    out = img.copy()
    out.putdata([table.get(p, p) for p in img.get_flattened_data()])
    return out


def shift(img, dx, dy):
    """Move a frame by whole pixels, dropping what falls off."""
    out = Image.new('RGBA', img.size, CLEAR)
    out.paste(img, (dx, dy))
    return out


def strip(imgs):
    """Frames side by side, left to right."""
    w, h = imgs[0].size
    out = Image.new('RGBA', (w * len(imgs), h), CLEAR)
    for i, im in enumerate(imgs):
        if im.size != (w, h):
            raise ValueError(f'frame {i} is {im.size}, want {(w, h)}')
        out.paste(im, (i * w, 0))
    return out


def bayer4():
    """4x4 ordered dither thresholds, 0..15."""
    return [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def save(name, img):
    """Check against the contract, then write public/px/<name>.png."""
    s = SPEC[name]
    want = (s['w'] * s['frames'], s['h'])
    if img.size != want:
        raise ValueError(f'{name}: {img.size}, contract says {want}')
    os.makedirs(PX, exist_ok=True)
    img.save(os.path.join(PX, name + '.png'), optimize=True)
    return os.path.join(PX, name + '.png')
