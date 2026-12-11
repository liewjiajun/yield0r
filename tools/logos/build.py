#!/usr/bin/env python3
"""Build the locally served wallet and coin logos from pinned, checked sources.

Reads tools/logos/sources.json. Every coin image is checked against its sha256, and every wallet
package against its npm integrity hash and the sha256 of the icon inside it. A file that does not
match stops the build, so a changed or swapped logo can never slip in quietly.
Why each source is trusted: docs/LOGOS.md.

Writes:
  public/logos/wallets/{phantom,solflare,backpack}.png
  public/logos/protocols/{kamino-lend,jupiter-lend}.png   each lender's own site icon
  public/logos/tokens/<exact mint>.png       one per coin in sources.json, nothing else
  src/lib/client/token-logo-mints.json       flat list of the mints that have a file

Each image is fitted into a 64x64 transparent square: aspect ratio kept, alpha kept, never
stretched, never recoloured. Colour profiles are converted to sRGB.

Needs Pillow and rsvg-convert (librsvg) for the three SVG sources.

Run:  python3 tools/logos/build.py                 # downloads into /tmp/y0r-logos-src once
      python3 tools/logos/build.py --seed DIR      # reuse files already in DIR (matched by sha256)
"""
import argparse, base64, hashlib, io, json, os, re, shutil, subprocess, sys, tarfile, time, urllib.request

from PIL import Image, ImageCms

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
SOURCES = os.path.join(os.path.dirname(__file__), 'sources.json')
REGISTRY = os.path.join(ROOT, 'src', 'lib', 'registry.json')
OUT_TOKENS = os.path.join(ROOT, 'public', 'logos', 'tokens')
OUT_WALLETS = os.path.join(ROOT, 'public', 'logos', 'wallets')
OUT_PROTOCOLS = os.path.join(ROOT, 'public', 'logos', 'protocols')
OUT_LIST = os.path.join(ROOT, 'src', 'lib', 'client', 'token-logo-mints.json')
CACHE = '/tmp/y0r-logos-src'
SIZE = 64
UA = 'Mozilla/5.0 (yield0r logo build)'


def sha256(b):
    return hashlib.sha256(b).hexdigest()


def fetch(url):
    for i in range(4):
        try:
            req = urllib.request.Request(url, headers={'user-agent': UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except Exception:
            if i == 3:
                raise
            time.sleep(4 * (i + 1))


def cached(key, url, check):
    """Bytes for url, from the cache when a good copy is there. check(bytes) raises when wrong."""
    path = os.path.join(CACHE, key)
    if os.path.exists(path):
        b = open(path, 'rb').read()
        try:
            check(b)
            return b
        except ValueError:
            os.remove(path)
    b = fetch(url)
    check(b)
    with open(path, 'wb') as f:
        f.write(b)
    time.sleep(0.7)      # be gentle with the hosts
    return b


def seed(directory, wanted):
    """Copy files from directory into the cache when their sha256 is one we want."""
    n = 0
    for base, _, files in os.walk(directory):
        for name in files:
            p = os.path.join(base, name)
            try:
                b = open(p, 'rb').read()
            except OSError:
                continue
            h = sha256(b)
            if h in wanted and not os.path.exists(os.path.join(CACHE, h)):
                shutil.copyfile(p, os.path.join(CACHE, h))
                n += 1
    print(f'seeded {n} file(s) from {directory}')


def to_srgb(im):
    icc = im.info.get('icc_profile')
    if not icc:
        return im
    src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
    dst = ImageCms.createProfile('sRGB')
    mode = 'RGBA' if im.mode in ('RGBA', 'LA', 'PA') or 'transparency' in im.info else 'RGB'
    return ImageCms.profileToProfile(im.convert(mode), src, dst, outputMode=mode)


def open_image(b, svg):
    if svg:
        png = subprocess.run(['rsvg-convert', '-w', '512', '-h', '512', '-a'], input=b,
                             capture_output=True, check=True).stdout
        return Image.open(io.BytesIO(png)).convert('RGBA')
    im = Image.open(io.BytesIO(b))
    im.load()
    return to_srgb(im).convert('RGBA')


def fit(im):
    """Fit into a SIZE square with transparent padding. Aspect ratio and alpha are kept."""
    w, h = im.size
    scale = SIZE / max(w, h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    small = im.resize((nw, nh), Image.LANCZOS)      # Pillow premultiplies alpha for RGBA here
    out = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    out.paste(small, ((SIZE - nw) // 2, (SIZE - nh) // 2))
    return out


def save(im, path):
    buf = io.BytesIO()
    im.save(buf, 'PNG', optimize=True)
    with open(path, 'wb') as f:
        f.write(buf.getvalue())
    return len(buf.getvalue())


def wallet_icon(w):
    def check_tgz(b):
        algo, want = w['integrity'].split('-', 1)
        if base64.b64encode(hashlib.new(algo, b).digest()).decode() != want:
            raise ValueError(f'{w["package"]} tarball does not match its npm integrity')
    tgz = cached(f'{w["name"]}-{w["version"]}.tgz', w['tarball'], check_tgz)
    with tarfile.open(fileobj=io.BytesIO(tgz)) as t:
        js = t.extractfile(w['file']).read().decode()
    m = re.search(r"icon\s*=\s*'data:image/(png|svg\+xml);base64,([A-Za-z0-9+/=]+)'", js)
    if not m:
        raise SystemExit(f'{w["package"]}: no inline icon in {w["file"]}')
    raw = base64.b64decode(m.group(2))
    if sha256(raw) != w['iconSha256']:
        raise SystemExit(f'{w["package"]}: icon sha256 changed, check it by eye before re-pinning')
    return open_image(raw, m.group(1) == 'svg+xml')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--seed', help='folder of already downloaded source files, matched by sha256')
    args = ap.parse_args()

    src = json.load(open(SOURCES))
    reg = json.load(open(REGISTRY))
    known = {t['mint'] for t in reg['tokens']}
    os.makedirs(CACHE, exist_ok=True)
    if args.seed:
        seed(args.seed, {t['sha256'] for t in src['tokens']})

    os.makedirs(OUT_WALLETS, exist_ok=True)
    for w in src['wallets']:
        n = save(fit(wallet_icon(w)), os.path.join(OUT_WALLETS, w['name'] + '.png'))
        print(f'wallet {w["name"]:9} {n:6} bytes  from {w["package"]}@{w["version"]}')

    os.makedirs(OUT_PROTOCOLS, exist_ok=True)
    for p in src.get('protocols', []):
        def check_p(b, want=p['sha256'], name=p['name']):
            if sha256(b) != want:
                raise ValueError(f'{name}: source sha256 changed, check it by eye before re-pinning')
        b = cached(p['sha256'], p['url'], check_p)
        n = save(fit(open_image(b, p['svg'])), os.path.join(OUT_PROTOCOLS, p['name'] + '.png'))
        print(f'proto  {p["name"]:12} {n:6} bytes  from {p["url"]}')

    os.makedirs(OUT_TOKENS, exist_ok=True)
    done = []
    for t in src['tokens']:
        mint = t['mint']
        if mint not in known:
            raise SystemExit(f'{t["symbol"]}: mint {mint} is not in registry.json')

        def check(b, want=t['sha256'], sym=t['symbol']):
            if sha256(b) != want:
                raise ValueError(f'{sym}: source sha256 changed, check it by eye before re-pinning')
        b = cached(t['sha256'], t['url'], check)
        n = save(fit(open_image(b, t['svg'])), os.path.join(OUT_TOKENS, mint + '.png'))
        done.append(mint)
        print(f'token  {t["symbol"]:8} {n:6} bytes  {mint}')

    for f in os.listdir(OUT_TOKENS):      # only files this build made may stay
        if f.endswith('.png') and f[:-4] not in done:
            os.remove(os.path.join(OUT_TOKENS, f))
            print(f'removed stale {f}')

    with open(OUT_LIST, 'w') as f:
        json.dump(done, f, indent=2)
        f.write('\n')
    missing = [t['symbol'] for t in reg['tokens'] if t['mint'] not in done]
    print(f'{len(done)} of {len(reg["tokens"])} registry coins have a logo' + (f'; missing: {", ".join(missing)}' if missing else ''))
    if reg['wsol'] not in done:
        print('warning: native SOL (registry wsol mint) has no logo')


if __name__ == '__main__':
    sys.exit(main())
