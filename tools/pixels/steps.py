"""The three move steps, 16x16: take out, swap, put in. One set: the same open grey box and the
same cyan arrow in all of them. The arrow always flows left to right across the set:
  step-out   [box]->      the arrow leaves through the open side
  step-swap   ->/<-       two of the same arrow, one each way
  step-in     ->[box]     the arrow tip is inside the box
The arrow sprite reuses the same arrow, so every arrow on the site is one drawing.
"""
from pal import draw, lit, rows_of, save

# The one arrow: 11 wide, 7 tall, 3 row shaft, head steps 1 pixel per column (45 degrees).
ARROW = """
.......#...
.......##..
##########.
###########
##########.
.......##..
.......#...
"""

# Open box, open side on the right (for take out). Hand lit: white top and left, shade bottom
# and right, coal inside. Outline navy with single pixel corner cuts. Box is symmetric about row 8.
BOX_OUT = """
................
.NNNNNNNNN......
NWWWWWWWWMN.....
NWYYYYYYYMN.....
NWYKKKKKKK......
NWYKKKKKKK......
NWYKKKKKKK......
NWYKKKKKKK......
NWYKKKKKKK......
NWYKKKKKKK......
NWYKKKKKKK......
NWYKKKKKKK......
NWYKKKKKKK......
NWYYYYYYYMN.....
NYMMMMMMMMN.....
.NNNNNNNNN......
"""

# The same box turned round, open side on the left (for put in), relit so light stays top left.
BOX_IN = """
................
......NNNNNNNNN.
.....NWWWWWWWWYN
.....NWYYYYYYYMN
......KKKKKKKYMN
......KKKKKKKYMN
......KKKKKKKYMN
......KKKKKKKYMN
......KKKKKKKYMN
......KKKKKKKYMN
......KKKKKKKYMN
......KKKKKKKYMN
......KKKKKKKYMN
.....NWYYYYYYYMN
.....NYMMMMMMMMN
......NNNNNNNNN.
"""


def arrow_rows(x, y, left=False):
    """The arrow as a lit 16x16 map with its body's top left corner at (x, y)."""
    a = rows_of(ARROW)
    if left:
        a = [r[::-1] for r in a]  # mirror the silhouette, then light it, so the light stays put
    grid = [['.'] * 16 for _ in range(16)]
    for j, r in enumerate(a):
        for i, ch in enumerate(r):
            if ch == '#':
                grid[y + j][x + i] = '#'
    return lit([''.join(r) for r in grid], 'C', hi='W', lo='L')


def arrow_img(x, y, left=False):
    return draw(arrow_rows(x, y, left), 16, 16)


def on_box(box, x, y):
    img = draw(rows_of(box), 16, 16)
    img.alpha_composite(arrow_img(x, y))
    return img


def build():
    out = [save('step-out', on_box(BOX_OUT, 4, 5))]
    swap = arrow_img(4, 1)
    swap.alpha_composite(arrow_img(1, 8, left=True))
    out.append(save('step-swap', swap))
    out.append(save('step-in', on_box(BOX_IN, 1, 5)))
    return out


if __name__ == '__main__':
    print('\n'.join(build()))
