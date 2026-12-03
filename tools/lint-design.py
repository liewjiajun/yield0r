#!/usr/bin/env python3
"""Mechanical check of the yield0r design rules in docs/DESIGN.md. Exit 1 on any breach.

  python3 tools/lint-design.py            # check src and public/px
"""
import json, os, re, sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..'))
PALETTE = {'#000033', '#000066', '#000099', '#0000CC', '#00CCFF', '#00FF66', '#006600', '#FFCC00',
           '#FF0099', '#FF3333', '#990000', '#FFFFCC', '#CCCCCC', '#FFFFFF', '#666666', '#333333'}
# The light theme adds one colour, the Windows 95 desktop teal (web safe), and only in its own file.
LIGHT_ONLY = {'#009999'}
LIGHT_FILE = os.path.join('src', 'app', 'theme-light.css')
DURATIONS = {125, 250, 500, 1000}
problems = []


def bad(path, line, msg):
    problems.append(f'{os.path.relpath(path, ROOT)}:{line}: {msg}')


def norm_hex(h):
    h = h.upper()
    return '#' + ''.join(c * 2 for c in h[1:]) if len(h) == 4 else h


def strip_comments(text):
    return re.sub(r'/\*.*?\*/', lambda m: re.sub(r'[^\n]', ' ', m.group(0)), text, flags=re.S)


def check_text(path):
    raw = open(path, encoding='utf-8').read()
    is_css = path.endswith('.css')
    allowed = PALETTE | LIGHT_ONLY if os.path.relpath(path, ROOT) == LIGHT_FILE else PALETTE
    text = strip_comments(raw) if is_css else raw
    for n, line in enumerate(text.split('\n'), 1):
        if re.search('[\u2013\u2014]', raw.split('\n')[n - 1]):
            bad(path, n, 'long dash (U+2013 or U+2014)')
        for h in re.findall(r'#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b', line):
            if is_css or re.search(r'''['"`]#''', line):
                if norm_hex(h) not in allowed:
                    where = 'the 16 colour palette' if allowed is PALETTE else 'the palette plus the light theme teal'
                    bad(path, n, f'colour {h} is not in {where}')
        if re.search(r'\b(rgba?|hsla?|oklch|oklab|color-mix)\s*\(', line):
            bad(path, n, 'colour function: use a palette token')
        if not is_css:
            continue
        if re.search(r'border(-[a-z]+)*-radius', line):
            bad(path, n, 'border-radius: corners are square')
        if re.search(r'(linear|radial|conic)-gradient|box-shadow|text-shadow|\bfilter\s*:|backdrop-filter', line):
            bad(path, n, 'gradient, shadow or filter: use a dithered tile or a bevel')
        if re.search(r'\b(animation|transition)(-timing-function)?\s*:', line):
            if re.search(r'\b(ease|ease-in|ease-out|ease-in-out|linear|cubic-bezier)\b', line):
                bad(path, n, 'easing: every animation and transition uses steps()')
            is_named = re.search(r'\b(animation|transition)\s*:', line) and not re.search(r':\s*(none|inherit|initial|unset)\b', line)
            if is_named and 'steps(' not in line and 'var(' not in line and re.search(r'\d(ms|s)\b', line):
                bad(path, n, 'no steps() on a timed animation or transition')
        for num, unit in re.findall(r'(?<![\w.#-])(\d*\.?\d+)(ms|s)\b', line):
            if re.search(r'\b(animation|transition)[a-z-]*\s*:', line) and 'delay' not in line:
                ms = float(num) * (1000 if unit == 's' else 1)
                if ms not in DURATIONS and ms != 0:
                    bad(path, n, f'duration {num}{unit}: use 125, 250, 500 or 1000 ms')
        for num in re.findall(r'(?<![\w.#-])(\d*\.?\d+)px\b', line):
            v = float(num)
            if v != int(v) or int(v) % 2:
                bad(path, n, f'{num}px: lengths are even whole pixels')


def check_png(path):
    try:
        from PIL import Image
    except ImportError:
        bad(path, 0, 'Pillow missing, PNG not checked')
        return
    im = Image.open(path).convert('RGBA')
    seen = set()
    for r, g, b, a in im.getdata():
        if a == 0:
            continue
        if a != 255:
            bad(path, 0, 'partly transparent pixel: sprites are hard edged')
            return
        seen.add('#%02X%02X%02X' % (r, g, b))
    extra = sorted(seen - PALETTE)
    if extra:
        bad(path, 0, f'{len(extra)} colours outside the palette, e.g. {", ".join(extra[:4])}')


def check_sprites():
    spec_path = os.path.join(ROOT, 'src', 'lib', 'sprites.json')
    spec = json.load(open(spec_path))
    try:
        from PIL import Image
    except ImportError:
        return
    for name, s in spec.items():
        if name.startswith('_'):
            continue
        p = os.path.join(ROOT, 'public', 'px', name + '.png')
        if not os.path.exists(p):
            bad(p, 0, 'sprite listed in sprites.json is missing')
            continue
        w, h = Image.open(p).size
        if (w, h) != (s['w'] * s['frames'], s['h']):
            bad(p, 0, f'size {w}x{h}, contract says {s["w"] * s["frames"]}x{s["h"]}')


for base, _, files in os.walk(os.path.join(ROOT, 'src')):
    for f in files:
        if f.endswith(('.css', '.tsx', '.ts')):
            check_text(os.path.join(base, f))
px = os.path.join(ROOT, 'public', 'px')
if os.path.isdir(px):
    for f in sorted(os.listdir(px)):
        if f.endswith('.png'):
            check_png(os.path.join(px, f))
if '--no-sprites' not in sys.argv:
    check_sprites()
for p in problems:
    print(p)
print(f'{len(problems)} problem(s)')
sys.exit(1 if problems else 0)
