"""Contact sheet: every sprite, every frame, at 8x on navy and on grey.

  python3 tools/pixels/sheet.py [scale] [--split]

Writes /home/deck/marketing/data/scratch/yield0r/shots/sprites-sheet.png
(navy panel on top, grey panel below). --split also writes -navy and -grey halves.
Tiling sprites get an extra sample repeated, so seams show.
"""
import os
import sys

from PIL import Image, ImageDraw

from pal import PX, SPEC, rgba

OUT = '/home/deck/marketing/data/scratch/yield0r/shots/sprites-sheet.png'
GAP = 4        # art pixels between frames
GROUP = 10     # art pixels between sprites sharing a row
LABEL = 3      # art pixels of label band above each row
WRAP = 230     # art pixels before a row wraps
TILES = {'titlebar': (3, 2), 'rule': (3, 2), 'hazard': (4, 2), 'stars': (2, 1)}


def frame_list(name):
    s = SPEC[name]
    p = os.path.join(PX, name + '.png')
    if not os.path.exists(p):
        return []
    im = Image.open(p).convert('RGBA')
    return [im.crop((i * s['w'], 0, (i + 1) * s['w'], s['h'])) for i in range(s['frames'])]


def tiled(name, cols, rows):
    s = SPEC[name]
    im = Image.open(os.path.join(PX, name + '.png')).convert('RGBA').crop((0, 0, s['w'], s['h']))
    out = Image.new('RGBA', (s['w'] * cols, s['h'] * rows))
    for y in range(rows):
        for x in range(cols):
            out.paste(im, (x * s['w'], y * s['h']))
    return out


def layout():
    """Rows of placed items: [(x, label, [frames])]. Sprites share a row while they fit."""
    rows, row, x = [], [], GAP
    for name in SPEC:
        fr = frame_list(name)
        if not fr:
            continue
        if name in TILES:
            fr.append(tiled(name, *TILES[name]))
        w = sum(f.width + GAP for f in fr) - GAP
        if row and x + w > WRAP:
            rows.append(row)
            row, x = [], GAP
        row.append((x, name, fr))
        x += w + GROUP
    rows.append(row)
    return rows


def panel(ground, scale):
    rows = layout()
    width = max(x + sum(f.width + GAP for f in fr) for x, _, fr in sum(rows, []))
    heights = [LABEL + max(f.height for _, _, fr in r for f in fr) + GAP for r in rows]
    art = Image.new('RGBA', (width + GAP, sum(heights) + GAP), rgba(ground))
    labels, y = [], GAP
    for r, h in zip(rows, heights):
        for x0, name, fr in r:
            labels.append((x0, y, name))
            x = x0
            for f in fr:
                art.alpha_composite(f, (x, y + LABEL))
                x += f.width + GAP
        y += h
    big = art.resize((art.width * scale, art.height * scale), Image.NEAREST)
    d = ImageDraw.Draw(big)
    ink = rgba('P' if ground == 'N' else 'N')
    for lx, ly, name in labels:
        d.text((lx * scale, ly * scale), name, fill=ink)
    return big


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    scale = int(args[0]) if args else 8
    a, b = panel('N', scale), panel('Y', scale)
    sheet = Image.new('RGB', (max(a.width, b.width), a.height + b.height), rgba('K')[:3])
    sheet.paste(a, (0, 0))
    sheet.paste(b, (0, a.height))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    sheet.save(OUT)
    print(OUT, sheet.size)
    if '--split' in sys.argv:
        for tag, im in (('navy', a), ('grey', b)):
            p = OUT.replace('.png', f'-{tag}.png')
            im.convert('RGB').save(p)
            print(p, im.size)


if __name__ == '__main__':
    main()
