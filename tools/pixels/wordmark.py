"""The wordmark: "yield0r" in a hand-made bitmap letter set, 64x16, six frames.

Letters are 7 pixels tall (ascender to baseline), x-height 5, 2 pixel stems and 1 pixel bars,
paper with a hot drop 1 down and 1 right, and a navy outline round both. The zero is a 10x10 coin that spins in step with
the coin sprite: full, three quarters, edge, three quarters back, full back, edge.
"""
from PIL import Image

from pal import CLEAR, draw, frames, rgba, save, strip

# 9 rows: ascender rows 0-1, x-height rows 2-6, descender rows 7-8. '#' is ink.
GLYPHS = {
    'y': """
......
......
##..##
##..##
##..##
##..##
.#####
....##
.####.
""",
    'i': """
##
..
##
##
##
##
##
..
..
""",
    'e': """
......
......
.####.
##..##
######
##....
.####.
......
......
""",
    'l': """
##
##
##
##
##
##
##
..
..
""",
    'd': """
....##
....##
.#####
##..##
##..##
##..##
.#####
......
......
""",
    'r': """
.....
.....
#####
##..#
##...
##...
##...
.....
.....
""",
}

MINI = """
...NNNN... ...NNNN... ....NN.... ...NNNN... ...NNNN... ....NN....
.NNWWWSNN. ..NWWWSN.. ...NWSN... ..NSWWWN.. .NNWWWSNN. ...NWSN...
.NWSSSSSN. .NWSSSSKN. ...NWSN... .NSWSSSSN. .NWSSSSSN. ...NWSN...
NWSSKWSSMN .NWSKWSKN. ...NWSN... .NSWSSSMN. NWSSSSSSMN ...NWSN...
NWSSKWSSMN .NWSKWSKN. ...NWMN... .NMWKKKMN. NWSKKKKSMN ...NWMN...
NWSSKWSSMN .NWSKWSKN. ...NSMN... .NMSWWWMN. NWSWWWWSMN ...NSMN...
NWSSKWSSMN .NWSKWSKN. ...NSMN... .NMSSSSMN. NWSSSSSSMN ...NSMN...
.NSSSSSMN. .NSSSSMKN. ...NSMN... .NMSSSSMN. .NSSSSSMN. ...NSMN...
.NNSMMMNN. ..NSMMKN.. ...NSKN... ..NMSMMN.. .NNSMMMNN. ...NSKN...
...NNNN... ...NNNN... ....NN.... ...NNNN... ...NNNN... ....NN....
"""

WORD = 'yield0r'
GAP = 2          # columns between letters
COIN_GAP = 1     # columns between a letter and the coin (its navy rim adds the rest)
TOP = 3          # row of the ascender top: 2 clear rows above the coin, 2 below the drop


def glyph(ch):
    return [r for r in GLYPHS[ch].strip('\n').split('\n')]


def layout():
    """x position of each character, and total width including the drop."""
    xs, x = [], 0
    for i, ch in enumerate(WORD):
        if i:
            x += COIN_GAP if '0' in (ch, WORD[i - 1]) else GAP
        xs.append(x)
        x += 10 if ch == '0' else len(glyph(ch)[0])
    return xs, x + 3  # the drop adds 1, the outline 1 a side


def letters():
    """Paper letters with the hot drop and a navy outline round both, on a 64x16 frame.
    The outline keeps the paper legible on the grey panels as well as on the navy ground."""
    xs, width = layout()
    ox = (64 - width) // 2 + 1  # +1: room for the outline on the left
    img = Image.new('RGBA', (64, 16), CLEAR)
    for colour, d in (('H', 1), ('P', 0)):
        for ch, x in zip(WORD, xs):
            if ch == '0':
                continue
            rows = [r.replace('#', colour) for r in glyph(ch)]
            draw(rows, img=img, at=(ox + x + d, TOP + d))
    ink = [(x, y) for y in range(16) for x in range(64) if img.getpixel((x, y))[3]]
    for x, y in ink:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if 0 <= x + dx < 64 and 0 <= y + dy < 16 and not img.getpixel((x + dx, y + dy))[3]:
                img.putpixel((x + dx, y + dy), rgba('N'))
    return img, ox + xs[WORD.index('0')]


def build():
    base, cx = letters()
    out = []
    for f in frames(MINI):
        im = base.copy()
        draw(f, img=im, at=(cx, TOP - 1))
        out.append(im)
    return [save('wordmark', strip(out))]


if __name__ == '__main__':
    print('\n'.join(build()))
