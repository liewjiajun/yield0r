#!/usr/bin/env python3
"""Append staking coins from CoinGecko's "Liquid Staked SOL" category to src/lib/registry.json.

Only appends. The entries already in the registry are never changed or reordered.
Every value comes from a live answer:
  category list  https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&category=liquid-staked-sol&per_page=250
  Solana mint    https://api.coingecko.com/api/v3/coins/list?include_platform=true   (platforms.solana)
  decimals, symbol and name
                 https://api.geckoterminal.com/api/v2/networks/solana/tokens/<mint>/info
A coin is added when its market cap is at least $5,000,000 and neither its CoinGecko id nor its
mint is in the registry. A coin with no Solana mint or no on-chain decimals is left out and named.

Run:  python3 tools/add-cg-lsts.py            # writes the registry
      python3 tools/add-cg-lsts.py --dry      # prints what it would add
"""
import json, os, sys, time, urllib.error, urllib.request

CG = 'https://api.coingecko.com/api/v3'
GT = 'https://api.geckoterminal.com/api/v2'
CATEGORY = 'liquid-staked-sol'
MIN_MARKET_CAP = 5_000_000          # USD
SEEN_IN = 'coingecko:' + CATEGORY
OUT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', 'src', 'lib', 'registry.json'))
SPACING_S = 2.5                     # the keyless CoinGecko API answers 429 quickly

_last = [0.0]


def get(url, tries=6):
    for i in range(tries):
        wait = _last[0] + SPACING_S - time.time()
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(url, headers={'accept': 'application/json', 'user-agent': 'yield0r-registry'})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if i == tries - 1:
                raise
            time.sleep(30 * (i + 1) if e.code == 429 else 6 + 6 * i)
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(6 + 6 * i)


def pick(markets, mint_of, have_ids, have_mints):
    """The category coins to add, largest first, and the ones left out with why."""
    add, skipped = [], []
    for c in sorted(markets, key=lambda c: -(c.get('market_cap') or 0)):
        cap = c.get('market_cap') or 0
        if cap < MIN_MARKET_CAP:
            continue
        if c['id'] in have_ids:
            continue
        mint = mint_of.get(c['id'])
        if not mint:
            skipped.append((c['id'], 'CoinGecko gives no Solana mint'))
            continue
        if mint in have_mints:
            skipped.append((c['id'], f'mint {mint} is already in the registry under another id'))
            continue
        add.append((c, mint))
    return add, skipped


def main():
    dry = '--dry' in sys.argv
    reg = json.load(open(OUT))
    have_ids = {t['coingeckoId'] for t in reg['tokens'] if t.get('coingeckoId')}
    have_mints = {t['mint'] for t in reg['tokens']}

    markets = get(f'{CG}/coins/markets?vs_currency=usd&category={CATEGORY}&per_page=250&page=1')
    print(f'category {CATEGORY}: {len(markets)} coins', file=sys.stderr)
    coins = get(f'{CG}/coins/list?include_platform=true')
    mint_of = {c['id']: (c.get('platforms') or {}).get('solana') for c in coins}

    add, skipped = pick(markets, mint_of, have_ids, have_mints)
    new = []
    for c, mint in add:
        got = get(f'{GT}/networks/solana/tokens/{mint}/info')
        info = (got or {}).get('data', {}).get('attributes', {})
        if info.get('address') != mint or not isinstance(info.get('decimals'), int) or not info.get('symbol'):
            skipped.append((c['id'], 'GeckoTerminal gives no on-chain decimals or symbol for its mint'))
            continue
        e = {'mint': mint, 'symbol': info['symbol'], 'name': info.get('name') or c['name'], 'decimals': info['decimals'],
             'seenIn': [SEEN_IN], 'coingeckoId': c['id'], 'family': 'SOL', 'isLst': True}
        new.append(e)
        print(f"add  {e['symbol']:10} cap=${c['market_cap']:,.0f} dec={e['decimals']} cg={c['id']} {mint}", file=sys.stderr)
    for cid, why in skipped:
        print(f'left out {cid}: {why}', file=sys.stderr)

    if dry or not new:
        print(f'{len(new)} to add' + (' (dry run, nothing written)' if dry else ''), file=sys.stderr)
        return
    reg['tokens'].extend(new)
    with open(OUT, 'w') as f:
        json.dump(reg, f, indent=2)
        f.write('\n')
    print(f'appended {len(new)} coins to {OUT}', file=sys.stderr)


if __name__ == '__main__':
    main()
