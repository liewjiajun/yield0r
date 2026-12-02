#!/usr/bin/env python3
"""Rebuild every yield0r sprite from the hand-written pixel maps in tools/pixels.

  python3 tools/pixels/build.py           # all of public/px, plus src/app/icon.png
  python3 tools/pixels/build.py --sheet   # also redraw the 8x contact sheet

Then check every file against src/lib/sprites.json: size, colours, hard alpha.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from PIL import Image  # noqa: E402

import coin  # noqa: E402
import icons  # noqa: E402
import signs  # noqa: E402
import steps  # noqa: E402
import tiles  # noqa: E402
import wordmark  # noqa: E402
from pal import HEX, PX, ROOT, SPEC  # noqa: E402

PALETTE = {tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in HEX.values()}


def check(path, size=None):
    im = Image.open(path).convert('RGBA')
    if size and im.size != size:
        return f'{path}: size {im.size}, want {size}'
    for r, g, b, a in im.get_flattened_data():
        if a not in (0, 255):
            return f'{path}: alpha {a}'
        if a and (r, g, b) not in PALETTE:
            return f'{path}: colour #{r:02X}{g:02X}{b:02X} not in palette'
    return None


def main():
    made = []
    for part in (coin, wordmark, tiles, signs, icons, steps):
        made += part.build()
    fav = os.path.join(ROOT, 'src', 'app', 'favicon.ico')
    if os.path.exists(fav):
        os.remove(fav)  # src/app/icon.png (the coin) replaces it
        print('removed', os.path.relpath(fav, ROOT))
    errs = []
    for name, s in SPEC.items():
        p = os.path.join(PX, name + '.png')
        if not os.path.exists(p):
            errs.append(f'{name}: not made')
            continue
        e = check(p, (s['w'] * s['frames'], s['h']))
        if e:
            errs.append(e)
    e = check(os.path.join(ROOT, 'src', 'app', 'icon.png'), (32, 32))
    if e:
        errs.append(e)
    for p in made:
        print('wrote', os.path.relpath(p, ROOT))
    for e in errs:
        print('PROBLEM', e)
    print(f'{len(made)} file(s), {len(errs)} problem(s)')
    if '--sheet' in sys.argv:
        import sheet
        sys.argv = [sys.argv[0], '8', '--split']
        sheet.main()
    return 1 if errs else 0


if __name__ == '__main__':
    sys.exit(main())
