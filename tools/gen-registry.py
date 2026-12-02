#!/usr/bin/env python3
"""Build src/lib/registry.json: the tokens yield0r knows, taken from live data.

Nothing in the registry is typed by hand. Mints, decimals and CoinGecko ids come from:
  Jupiter Lend   https://lite-api.jup.ag/lend/v1/earn/tokens
  Jupiter tokens https://lite-api.jup.ag/tokens/v2/tag?query=lst
  Kamino Lend    https://api.kamino.finance/kamino-market/<market>/reserves/metrics
  GeckoTerminal  https://api.geckoterminal.com/api/v2/networks/solana/tokens/<mint>/info

Run:  python3 tools/gen-registry.py
"""
import json, sys, time, urllib.request, urllib.error, datetime, os

KAMINO_MAIN = '7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF'
WSOL = 'So11111111111111111111111111111111111111112'
STABLE_SYMBOLS = {'USDC', 'USDT', 'USDS', 'USDG', 'PYUSD', 'JUPUSD', 'USDGO', 'FDUSD', 'USD1', 'USDE'}
LST_MIN_LIQUIDITY = 5_000_000      # USD, from Jupiter
LST_MAX = 10
KAMINO_MIN_SUPPLY = 5_000_000      # USD
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'lib', 'registry.json')


CACHE = '/tmp/y0r-registry-cache.json'      # so a rerun after a rate limit does not ask again
try:
    _cache = json.load(open(CACHE))
except Exception:
    _cache = {}


def get_cached(url):
    if url not in _cache:
        _cache[url] = get(url)
        json.dump(_cache, open(CACHE, 'w'))
        time.sleep(2.5)
    return _cache[url]


def get(url, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'accept': 'application/json', 'user-agent': 'yield0r-registry'})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:      # GeckoTerminal does not know this coin
                return None
            if i == tries - 1:
                raise
            time.sleep(25 * (i + 1) if e.code == 429 else 6 + 6 * i)
        except Exception as e:  # rate limits and timeouts: wait and retry
            if i == tries - 1:
                raise
            time.sleep(6 + 6 * i)


def main():
    earn = get('https://lite-api.jup.ag/lend/v1/earn/tokens')
    lst_all = get('https://lite-api.jup.ag/tokens/v2/tag?query=lst')
    reserves = get(f'https://api.kamino.finance/kamino-market/{KAMINO_MAIN}/reserves/metrics')

    receipts = {t['address'] for t in earn}
    lst_mints = {t['id'] for t in lst_all}
    tokens = {}          # mint -> entry

    def add(mint, symbol, name, decimals, seen_in):
        e = tokens.setdefault(mint, {'mint': mint, 'symbol': symbol, 'name': name, 'decimals': decimals, 'seenIn': []})
        if seen_in not in e['seenIn']:
            e['seenIn'].append(seen_in)
        if e.get('decimals') is None and decimals is not None:
            e['decimals'] = decimals

    add(WSOL, 'SOL', 'Solana', 9, 'native')
    for t in earn:
        a = t['asset']
        add(t['assetAddress'], 'SOL' if t['assetAddress'] == WSOL else a['symbol'], a['name'], a['decimals'], 'jupiter-lend')

    lsts = [t for t in lst_all if t.get('isVerified') and t['id'] != WSOL and t['id'] not in receipts
            and (t.get('liquidity') or 0) >= LST_MIN_LIQUIDITY]
    lsts.sort(key=lambda t: -(t.get('liquidity') or 0))
    for t in lsts[:LST_MAX]:
        add(t['id'], t['symbol'], t['name'], t['decimals'], 'lst')

    for r in reserves:
        if float(r['totalSupplyUsd']) >= KAMINO_MIN_SUPPLY:
            m = r['liquidityTokenMint']
            add(m, 'SOL' if m == WSOL else r['liquidityToken'], r['liquidityToken'], None, 'kamino-lend')

    mints = list(tokens)
    prices = {}
    for i in range(0, len(mints), 25):
        d = get('https://api.geckoterminal.com/api/v2/simple/networks/solana/token_price/' + ','.join(mints[i:i + 25]))
        prices.update(d['data']['attributes']['token_prices'])
        time.sleep(2.5)

    dropped = []
    for mint, e in list(tokens.items()):
        got = get_cached(f'https://api.geckoterminal.com/api/v2/networks/solana/tokens/{mint}/info')
        info = got['data']['attributes'] if got else {}
        if e['decimals'] is None and info.get('decimals') is None:
            dropped.append(e['symbol'])       # decimals are never guessed: leave the coin out
            del tokens[mint]
            continue
        e['coingeckoId'] = info.get('coingecko_coin_id')
        if e['decimals'] is None:
            e['decimals'] = info.get('decimals')
        if e['name'] == e['symbol'] and info.get('name'):
            e['name'] = info['name']
        price = float(prices[mint]) if prices.get(mint) else None
        if mint == WSOL or mint in lst_mints:
            fam = 'SOL'
        elif e['symbol'].upper() in STABLE_SYMBOLS and price is not None and 0.97 <= price <= 1.03:
            fam = 'USD'
        else:
            fam = 'OTHER'
        e['family'] = fam
        e['isLst'] = mint in lst_mints and mint != WSOL
        print(f"{e['symbol']:10} {fam:5} dec={e['decimals']} cg={e['coingeckoId']} price={price} {mint} {e['seenIn']}", file=sys.stderr)

    if dropped:
        print('left out, decimals unknown: ' + ', '.join(dropped), file=sys.stderr)
    out = {
        'generatedAt': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'wsol': WSOL,
        'kaminoMainMarket': KAMINO_MAIN,
        'tokens': sorted(tokens.values(), key=lambda e: (e['family'], e['symbol'].lower())),
    }
    with open(OUT, 'w') as f:
        json.dump(out, f, indent=2)
        f.write('\n')
    print(f'wrote {len(tokens)} tokens to {os.path.normpath(OUT)}', file=sys.stderr)


if __name__ == '__main__':
    main()
