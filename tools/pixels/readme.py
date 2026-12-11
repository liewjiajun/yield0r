"""Build the pictures in docs/readme/ for README.md: the moving logo and the wojak memes.

  python3 tools/pixels/readme.py

logo.gif     The wordmark (public/px/wordmark.png, six frames of 64 by 16) at 8 times, looping, clear ground.
banner.gif   The hackathon line as a 1997 dialog: a dithered title bar, a grey bevelled panel, the spinning coin
             (public/px/coin.png) and the words in Pixelify Sans, the site's pixel font, drawn at 1 art pixel
             and scaled 2 times with hard edges.
<name>.png   A meme, 96 by 96 art pixels at 4 times (384 square). The sources are tools/pixels/src/readme-<name>.png
             (1024 square, flat teal ground, MS Paint Wojak style, no words), made with an image model on
             11 Dec 2026. yielding.png uses tools/pixels/src/wojak-yielding.png, the same face as the site.

Each meme is cut to a 96 grid and every cell is snapped to a few colours of the site palette
(tools/pixels/pal.py), so the result is plain pixel art and the same every time it is built.
"""
import json
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'docs', 'readme')

SIZE = 96
SCALE = 4
LOGO_SCALE = 8

NAVY = (0, 0, 51)        # the line
WHITE = (255, 255, 255)  # faces, paper
TEAL = (0, 153, 153)     # the ground, as on the site's wojak
CYAN = (0, 204, 255)     # tears
RED = (255, 51, 51)      # the big button
SUN = (255, 204, 0)      # the hard hat
LIME = (0, 255, 102)     # the gecko
GREY = (204, 204, 204)   # screens, metal, boxes

# The memes and the one accent colour each may use besides navy, white and teal.
MEMES = {
    'yielding': ('wojak-yielding.png', 'cyan'),
    'tabs': ('readme-tabs.png', 'grey'),
    'gecko': ('readme-gecko.png', 'lime'),
    'button': ('readme-button.png', 'red'),
    'squint': ('readme-squint.png', 'grey'),
    'hardhat': ('readme-hardhat.png', 'sun'),
}
ACCENT = {'cyan': CYAN, 'grey': GREY, 'lime': LIME, 'red': RED, 'sun': SUN}


def accent_of(r, g, b):
    """The accent family of one source pixel, or None."""
    if b > 200 and r < 120 and g > 150:
        return 'cyan'
    if r > 180 and g < 90 and b < 90:
        return 'red'
    if r > 200 and g > 180 and b < 110:
        return 'sun'
    if g > 190 and r < 170 and b < 110:
        return 'lime'
    if max(r, g, b) - min(r, g, b) < 24 and 120 <= r <= 236:
        return 'grey'
    return None


def meme(src_name, accent):
    src = Image.open(os.path.join(HERE, 'src', src_name)).convert('RGB')
    w, h = src.size
    px = src.load()
    ground = px[8, 8]
    out = Image.new('RGB', (SIZE, SIZE), TEAL)
    for y in range(SIZE):
        y0, y1 = y * h // SIZE, (y + 1) * h // SIZE
        for x in range(SIZE):
            x0, x1 = x * w // SIZE, (x + 1) * w // SIZE
            dark = back = hit = 0
            for yy in range(y0, y1):
                for xx in range(x0, x1):
                    r, g, b = px[xx, yy]
                    if abs(r - ground[0]) + abs(g - ground[1]) + abs(b - ground[2]) < 70:
                        back += 1
                    elif r + g + b < 200:
                        dark += 1
                    elif accent_of(r, g, b) == accent:
                        hit += 1
            n = (y1 - y0) * (x1 - x0)
            if dark >= 0.22 * n:
                out.putpixel((x, y), NAVY)
            elif hit >= 0.30 * n:
                out.putpixel((x, y), ACCENT[accent])
            elif back <= 0.5 * n:
                out.putpixel((x, y), WHITE)
    return out.resize((SIZE * SCALE, SIZE * SCALE), Image.NEAREST)


def logo():
    spec = json.load(open(os.path.join(ROOT, 'src', 'lib', 'sprites.json')))['wordmark']
    strip = Image.open(os.path.join(ROOT, 'public', 'px', 'wordmark.png')).convert('RGBA')
    fw, fh = spec['w'], spec['h']
    sp = strip.load()
    colours = sorted({sp[x, y][:3] for y in range(strip.height) for x in range(strip.width) if sp[x, y][3] == 255})
    palette = [255, 0, 255] + [v for c in colours for v in c]  # index 0 is the clear ground
    palette += [0] * (768 - len(palette))
    index = {c: i + 1 for i, c in enumerate(colours)}
    frames = []
    for f in range(spec['frames']):
        part = strip.crop((f * fw, 0, (f + 1) * fw, fh))
        p = Image.new('P', (fw, fh), 0)
        p.putpalette(palette)
        for y in range(fh):
            for x in range(fw):
                c = part.getpixel((x, y))
                if c[3] == 255:
                    p.putpixel((x, y), index[c[:3]])
        frames.append(p.resize((fw * LOGO_SCALE, fh * LOGO_SCALE), Image.NEAREST))
    path = os.path.join(OUT, 'logo.gif')
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=spec['ms'], loop=0,
                   transparency=0, disposal=2, optimize=False)
    return path, frames[0].size, len(frames)


FONT = os.path.join(ROOT, 'node_modules', '@fontsource', 'pixelify-sans', 'files', 'pixelify-sans-latin-400-normal.woff')
BANNER_TITLE = 'Hackathon'
# One line per row; the middle word of row 2 is bold in the README sentence, so it is drawn in royal blue here.
BANNER_ROWS = [
    [('Long Tail hackathon (CoinGecko API x Superteam)', 'navy')],
    [('Trading and Financial Markets', 'royal'), (' track participant', 'navy')],
]
ROYAL = (0, 0, 153)
LINK = (0, 0, 204)
SHADE = (102, 102, 102)
COAL = (51, 51, 51)
BANNER_SCALE = 2


def banner():
    from PIL import ImageDraw, ImageFont
    font = ImageFont.truetype(FONT, 16)
    small = ImageFont.truetype(FONT, 12)
    ink = {'navy': NAVY, 'royal': ROYAL}
    coin = Image.open(os.path.join(ROOT, 'public', 'px', 'coin.png')).convert('RGBA')
    cw = json.load(open(os.path.join(ROOT, 'src', 'lib', 'sprites.json')))['coin']
    coin32 = [coin.crop((f * cw['w'], 0, (f + 1) * cw['w'], cw['h'])).resize((32, 32), Image.NEAREST) for f in range(cw['frames'])]
    pad, gap, line = 12, 12, 20
    text_w = max(sum(font.getlength(t) for t, _ in row) for row in BANNER_ROWS)
    w = int(2 + pad + 32 + gap + text_w + pad + 2)
    w += w % 2
    bar = 14
    body = pad * 2 + max(32, line * len(BANNER_ROWS))
    h = 2 + bar + 2 + body + 2
    frames = []
    for f in range(cw['frames']):
        im = Image.new('RGB', (w, h), GREY)
        d = ImageDraw.Draw(im)
        # Raised outer bevel: white top and left, coal bottom and right.
        d.line([(0, 0), (w - 1, 0)], WHITE); d.line([(0, 0), (0, h - 1)], WHITE)
        d.line([(0, h - 1), (w - 1, h - 1)], COAL); d.line([(w - 1, 0), (w - 1, h - 1)], COAL)
        d.line([(1, h - 2), (w - 2, h - 2)], SHADE); d.line([(w - 2, 1), (w - 2, h - 2)], SHADE)
        # Title bar: royal fading to link left to right, in a 4 by 4 ordered dither, as public/px/titlebar.png.
        bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
        for y in range(2, 2 + bar):
            for x in range(2, w - 2):
                level = (x - 2) / (w - 5) * 16
                d.point((x, y), LINK if bayer[y % 4][x % 4] < level else ROYAL)
        d.text((6, 2 + (bar - 12) // 2 - 1), BANNER_TITLE, font=small, fill=WHITE)
        top = 2 + bar + 2
        im.paste(coin32[f], (2 + pad, top + (body - 32) // 2), coin32[f])
        tx = 2 + pad + 32 + gap
        ty = top + (body - line * len(BANNER_ROWS)) // 2
        for i, row in enumerate(BANNER_ROWS):
            x = tx
            for text, colour in row:
                d.text((x, ty + i * line), text, font=font, fill=ink[colour])
                x += font.getlength(text)
        # Snap anti aliased glyph edges to the nearest palette colour so the art stays hard edged.
        pal = [GREY, WHITE, NAVY, ROYAL, LINK, SHADE, COAL, SUN, (153, 102, 0)] + [c[:3] for c in coin.get_flattened_data() if c[3] == 255]
        pal = list(dict.fromkeys(pal))
        px = im.load()
        for y in range(h):
            for x in range(w):
                c = px[x, y]
                px[x, y] = min(pal, key=lambda p: sum((a - b) ** 2 for a, b in zip(c, p)))
        frames.append(im.resize((w * BANNER_SCALE, h * BANNER_SCALE), Image.NEAREST).quantize(colors=32, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE))
    path = os.path.join(OUT, 'banner.gif')
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=cw['ms'], loop=0, disposal=1, optimize=False)
    return path, frames[0].size, len(frames)


def build():
    os.makedirs(OUT, exist_ok=True)
    print(*logo())
    print(*banner())
    for name, (src, accent) in MEMES.items():
        im = meme(src, accent)
        path = os.path.join(OUT, name + '.png')
        im.save(path, optimize=True)
        print(path, im.size, sorted(c for _, c in im.getcolors()))


if __name__ == '__main__':
    build()
