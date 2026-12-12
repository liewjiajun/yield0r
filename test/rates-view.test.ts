// All rates: one list with filters, pool rows, credits and the footer. Sample rows live only here and
// in /lab. Pool addresses start with "sample" so none can be taken for a real pool.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Family, Venue, YieldsResponse } from '../src/lib/types';
import type { LpPool, LpResponse } from '../src/lib/lp-types';
import type { Load } from '../src/lib/client/load';
import { MOCK_VENUES, T } from '../src/lib/client/mock';
import { ALL_RATES, allRows, lpRow, venueRow, type RateRow } from '../src/components/rates/rows';
import {
  categoryOf, clearRateFilter, earnWord, filterRows, isRateFiltered, lpFeeYield, lpFeeYield7d, rateOptions, rowRate, sortRows, topYields,
} from '../src/components/rates/view';
import { familyOf } from '../src/components/rates/family';
import { RatesWindow } from '../src/components/rates/RatesWindow';
import { RatesTable, STAKING_NOTE, STAKING_NOTE_LLAMA, stakingNote } from '../src/components/rates/RatesTable';
import { TopYields } from '../src/components/rates/TopYields';
import { WalletWindow } from '../src/components/wallet/WalletWindow';
import { Footer, LEGAL, MAKER_URL } from '../src/components/page/Footer';
import { OUR_WORK } from '../src/components/page/Credit';
import { MOCK_PORTFOLIO } from '../src/lib/client/mock-wallet';

const AT = '2026-12-04T06:00:00.000Z';
const base = MOCK_VENUES[0];
const venue = (id: string, apy: number, over: Partial<Venue> = {}): Venue => ({
  ...base, id, name: `${id} venue`, rate: { ...base.rate, apy }, actionable: true, rateUnknown: undefined, risk: [], ...over,
});
const lst = (id: string, apy: number, unknown = false) =>
  venue(id, apy, { protocol: 'lst', protocolName: 'Jito', deposit: T.SOL, receipt: T.JitoSOL, family: 'SOL', rateUnknown: unknown || undefined, rate: { ...base.rate, apy, method: 'measured', source: 'CoinGecko price history, 60 days' } });
const watch = (id: string, apy: number, protocolName: string, deposit = T.USDC, family: Family = 'USD') =>
  venue(id, apy, { protocol: 'watch', protocolName, name: `${deposit.symbol} on ${protocolName}`, deposit, family, actionable: false });
const pool = (address: string, over: Partial<LpPool> = {}): LpPool => ({
  address, dex: 'Orca', tokenA: { mint: T.JitoSOL.mint, symbol: 'JitoSOL' }, tokenB: { mint: T.SOL.mint, symbol: 'SOL' }, kind: 'concentrated',
  tvlUsd: 1_000_000, volume24hUsd: null, fee24hUsd: null, rewardAprPct: null, poolFeePct: null,
  source: 'GeckoTerminal', sourceUrl: `https://www.geckoterminal.com/solana/pools/${address}`, at: AT, comparison: null, ...over,
});
const yields = (venues: Venue[]): YieldsResponse => ({ at: AT, venues, warnings: [], attribution: [] });
const ok = <T,>(data: T): Load<T> => ({ state: 'ok', data });
/** Visible text: tooltip boxes left out (tested on their own), no space before a full stop or comma. */
const text = (html: string) => html.replace(/<span[^>]*role="tooltip"[^>]*>[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([.,])/g, '$1');
const ids = (rows: RateRow[]) => rows.map((r) => r.id);

describe('category and what you earn', () => {
  it('maps every kind of row to its category', () => {
    expect(categoryOf(venueRow(venue('j', 1)))).toBe('lending');
    expect(categoryOf(venueRow(venue('k', 1, { protocol: 'kamino-lend' })))).toBe('lending');
    expect(categoryOf(venueRow(lst('l', 7)))).toBe('staking');
    expect(categoryOf(venueRow(watch('w1', 5, 'Kamino Lend')))).toBe('lending');
    expect(categoryOf(venueRow(watch('w2', 5, 'Jupiter Lend', T.SOL, 'SOL')))).toBe('lending');
    expect(categoryOf(venueRow(watch('w3', 5, 'Bybit Staked Sol', T.SOL, 'SOL')))).toBe('staking');
    expect(categoryOf(venueRow(watch('w4', 5, 'Onre')))).toBe('other');
    expect(categoryOf(lpRow(pool('sample-a')))).toBe('lp');
  });

  it('names the kind of money, with incentives only when a pool reports some', () => {
    expect(earnWord(venueRow(venue('j', 1)))).toBe('Interest');
    expect(earnWord(venueRow(lst('l', 7)))).toBe('Staking rewards');
    expect(earnWord(lpRow(pool('sample-a')))).toBe('Trading fees');
    expect(earnWord(lpRow(pool('sample-b', { rewardAprPct: 0 })))).toBe('Trading fees');
    expect(earnWord(lpRow(pool('sample-c', { rewardAprPct: 2.5 })))).toBe('Trading fees + incentives');
  });
});

describe('pool fee yield', () => {
  it('prefers 24 hours, falls back to 7 days, and is null without real inputs', () => {
    const d1 = lpFeeYield({ fee7dUsd: 700, fee24hUsd: 500, tvlUsd: 36_500 });
    expect(d1?.window).toBe('24h');
    expect(d1?.pct).toBeCloseTo(500, 9);
    const w7 = lpFeeYield({ fee7dUsd: 700, fee24hUsd: null, tvlUsd: 36_500 });
    expect(w7?.window).toBe('7d');
    expect(w7?.pct).toBeCloseTo(100, 9);
    expect(lpFeeYield({ fee7dUsd: 700, fee24hUsd: Number.NaN, tvlUsd: 36_500 })?.window).toBe('7d');
    expect(lpFeeYield({ fee7dUsd: 700, fee24hUsd: -1, tvlUsd: 36_500 })?.window).toBe('7d');
    expect(lpFeeYield({ fee24hUsd: 100, tvlUsd: 36_500 })?.window).toBe('24h');
    for (const tvlUsd of [0, -5, null]) expect(lpFeeYield({ fee7dUsd: 7, fee24hUsd: 1, tvlUsd })).toBeNull();
    expect(lpFeeYield({ fee7dUsd: null, fee24hUsd: null, tvlUsd: 1000 })).toBeNull();
    expect(lpFeeYield({ fee7dUsd: Number.NaN, fee24hUsd: Number.NaN, tvlUsd: 1000 })).toBeNull();
    expect(lpFeeYield({ fee7dUsd: 5, fee24hUsd: 0, tvlUsd: 1000 })).toEqual({ pct: 0, window: '24h' });
    expect(lpFeeYield({ fee7dUsd: 0, fee24hUsd: null, tvlUsd: 1000 })).toEqual({ pct: 0, window: '7d' });
  });

  it('keeps the 7 day figure for Details, and null when it is not known', () => {
    expect(lpFeeYield7d({ fee7dUsd: 700, fee24hUsd: 500, tvlUsd: 36_500 })).toBeCloseTo(100, 9);
    expect(lpFeeYield7d({ fee7dUsd: 0, fee24hUsd: 5, tvlUsd: 1000 })).toBe(0);
    expect(lpFeeYield7d({ fee7dUsd: null, fee24hUsd: 5, tvlUsd: 1000 })).toBeNull();
    expect(lpFeeYield7d({ fee24hUsd: 5, tvlUsd: 1000 })).toBeNull();
    for (const tvlUsd of [0, -5, null, Number.NaN]) expect(lpFeeYield7d({ fee7dUsd: 7, fee24hUsd: 1, tvlUsd })).toBeNull();
    expect(lpFeeYield7d({ fee7dUsd: -1, fee24hUsd: 1, tvlUsd: 1000 })).toBeNull();
  });

  it('shows Not reported for a pool without a fee yield, never zero', () => {
    const html = renderToStaticMarkup(createElement(RatesTable, { rows: [lpRow(pool('sample-none'))], caption: 'x' }));
    const row = text(html.split('<tr class="venue-body"')[0]);
    expect(row).toContain('JitoSOL / SOL on Orca');
    expect(row).toContain('Liquidity pool');
    expect(row).toContain('Not reported');
    expect(row).not.toMatch(/0\.00%/);
  });

  it('says which window the rate used and links to the source but not to a pools page', () => {
    const html = renderToStaticMarkup(createElement(RatesTable, {
      rows: [
        lpRow(pool('sample-7', { fee7dUsd: 700, fee24hUsd: null })),
        lpRow(pool('sample-24', { fee24hUsd: 100 })),
        lpRow(pool('sample-both', { fee24hUsd: 500, fee7dUsd: 700, tvlUsd: 36_500 })),
      ], caption: 'x',
    }));
    const t = text(html);
    expect(t).toContain('Fee yield from the last 7 days of fees over pool size, as a yearly rate. Not a guaranteed return.');
    expect(t).not.toContain('Compare only');
    expect(t).toContain('Fee yield from the last 24 hours of fees over pool size, as a yearly rate. Not a guaranteed return.');
    expect(t).toContain('Fee yield from the last 24 hours of fees over pool size, as a yearly rate. Over the last 7 days it was 100.00%. Not a guaranteed return.');
    expect(t.match(/Over the last 7 days/g)).toHaveLength(1);
    expect(html).not.toContain('href="/pools"');
    expect(html).toContain('href="https://www.geckoterminal.com/solana/pools/sample-7"');
  });

  it('Details never say whether a pool can be maxxed: the button or the link on the row says it', () => {
    const move = { lpMint: 'sample-lp', lpDecimals: 9 };
    const html = renderToStaticMarkup(createElement(RatesTable, { rows: [lpRow(pool('sample-m', { fee7dUsd: 700, move })), lpRow(pool('sample-c', { fee7dUsd: 700 }))], caption: 'x', onMoveHere: () => undefined }));
    const t = text(html);
    expect(t).not.toContain('You can maxx into this pool');
    expect(t).not.toContain('Compare only');
    expect(t).toContain('Maxx here');
  });
});

describe('one list, highest first, unknown last', () => {
  const rows = allRows(
    [venue('a', 3), lst('st', 6), lst('unmeasured', 0, true), venue('b', 9, { tvlUsd: 10 }), watch('w', 5, 'Kamino Lend')],
    [pool('sample-hi', { fee24hUsd: 300, tvlUsd: 100_000 }), pool('sample-none', { tvlUsd: 2e9 }), pool('sample-lo', { fee24hUsd: 1 })],
  );

  it('ranks every row by rate with missing rates after every known one, in any order', () => {
    const sorted = ids(sortRows(rows, 'rate'));
    expect(sorted[0]).toBe('lp:sample-hi');
    expect(sorted.slice(-2).sort()).toEqual(['lp:sample-none', 'unmeasured'].sort());
    for (let i = 0; i < 20; i++) {
      const shuffled = [...rows].sort(() => Math.random() - 0.5);
      expect(ids(sortRows(shuffled, 'rate'))).toEqual(sorted);
      const once = sortRows(shuffled, 'rate');
      expect(ids(sortRows(once, 'rate'))).toEqual(ids(once));
    }
    const rates = sortRows(rows, 'rate').map(rowRate);
    const firstNull = rates.indexOf(null);
    expect(rates.slice(firstNull).every((r) => r === null)).toBe(true);
  });

  it('sorts by size too, with missing sizes last', () => {
    expect(ids(sortRows(rows, 'size'))[0]).toBe('lp:sample-none');
  });

  it('filters by each control, alone and combined, and Clear keeps the order', () => {
    const f = (part: Partial<typeof ALL_RATES>) => ids(filterRows(rows, { ...ALL_RATES, ...part }, familyOf));
    expect(f({})).toHaveLength(rows.length);
    expect(f({ cat: 'staking' }).sort()).toEqual(['st', 'unmeasured']);
    expect(f({ cat: 'lp' })).toHaveLength(3);
    expect(f({ cat: 'lending' }).sort()).toEqual(['a', 'b', 'w']);
    expect(f({ fam: 'USD' }).sort()).toEqual(['a', 'b', 'w']);
    expect(f({ fam: 'SOL' })).toHaveLength(5);
    expect(f({ fam: 'OTHER' })).toEqual([]);
    expect(f({ asset: 'SOL' }).sort()).toEqual(['lp:sample-hi', 'lp:sample-lo', 'lp:sample-none']);
    expect(f({ asset: 'JitoSOL' })).toHaveLength(5);
    expect(f({ venue: 'Kamino Lend' })).toEqual(['w']);
    expect(f({ venue: 'Orca' })).toHaveLength(3);
    // A pair search matches the pools and the JitoSOL staking rows, whose coin and venue hold both words.
    expect(f({ q: 'jitosol / sol' })).toHaveLength(5);
    expect(f({ q: 'jitosol / sol', cat: 'lp' })).toHaveLength(3);
    expect(f({ q: 'orca' })).toHaveLength(3);
    expect(f({ cat: 'lp', asset: 'JitoSOL', q: 'orca', sort: 'size' })[0]).toBe('lp:sample-none');
    expect(f({ cat: 'staking', fam: 'USD' })).toEqual([]);
    // Round 13: the "Can maxx" filter is gone; the filter has no such key.
    expect(Object.keys(ALL_RATES).sort()).toEqual(['asset', 'cat', 'fam', 'q', 'sort', 'venue']);
    const busy = { ...ALL_RATES, cat: 'lp' as const, q: 'x', sort: 'size' as const };
    expect(isRateFiltered(busy)).toBe(true);
    expect(clearRateFilter(busy)).toEqual({ ...ALL_RATES, sort: 'size' });
    expect(isRateFiltered({ ...ALL_RATES, sort: 'size' })).toBe(false);
  });

  it('offers each coin and venue present, A to Z', () => {
    const o = rateOptions(rows);
    expect(o.assets).toEqual(['JitoSOL', 'SOL', 'USDC']);
    expect(o.venues).toEqual(['Jito', 'Jupiter Lend', 'Kamino Lend', 'Orca']);
    expect(o.cats).toEqual(['lending', 'staking', 'lp']);
  });

  it('never puts a pool in Top yields: Top yields reads venues only', () => {
    const src = readFileSync(new URL('../src/components/rates/TopYields.tsx', import.meta.url), 'utf8');
    expect(src).not.toMatch(/lp-types|usePools|RateRow/);
    expect(topYields([venue('a', 3)]).map((v) => v.id)).toEqual(['a']);
    const app = readFileSync(new URL('../src/components/app/App.tsx', import.meta.url), 'utf8');
    expect(app).toMatch(/<TopYields load=\{yields\}/);
    expect(app).toMatch(/useMove\(address, !connected, venues,/);
  });
});

describe('All rates window', () => {
  const v = MOCK_VENUES;
  it('shows every rate in one list with filters, no tabs, first 15 then Show all', () => {
    const many = Array.from({ length: 20 }, (_, i) => venue(`v${i}`, i));
    const html = renderToStaticMarkup(createElement(RatesWindow, { load: ok(yields(many)) }));
    expect(html).not.toContain('role="tab"');
    const t = text(html);
    for (const l of ['Category', 'Asset type', 'Asset', 'Protocol', 'Search', 'Sort by']) expect(t).toContain(l);
    expect(t).toContain('20 of 20 rates');
    expect(t).toContain('Show all 20');
    expect((html.match(/<tbody class="venue"/g) ?? []).length).toBe(15);
    expect(html.indexOf('v19 venue')).toBeLessThan(html.indexOf('v18 venue'));
  });

  it('adds a one line pool skeleton while pools load, then pool rows', () => {
    const wait = text(renderToStaticMarkup(createElement(RatesWindow, { load: ok(yields(v)), pools: { state: 'loading' } })));
    expect(wait).toContain('Loading pools...');
    const lp: LpResponse = { at: AT, pools: [pool('sample-x', { fee24hUsd: 50 })], warnings: [] };
    const done = text(renderToStaticMarkup(createElement(RatesWindow, { load: ok(yields(v)), pools: ok(lp) })));
    expect(done).not.toContain('Loading pools...');
    expect(done).toContain('JitoSOL / SOL on Orca');
    expect(done).toContain(`${v.length + 1} of ${v.length + 1} rates`);
  });

  it('shows Not measured for an unmeasured staking coin and the staking source line in Details', () => {
    const html = renderToStaticMarkup(createElement(RatesTable, { rows: [venueRow(lst('u', 0, true))], caption: 'x' }));
    const row = text(html.split('<tr class="venue-body"')[0]);
    expect(row).toContain('Not measured');
    expect(row).not.toContain('0.00%');
    expect(text(html)).toContain(STAKING_NOTE);
    expect(STAKING_NOTE).toBe('Staking rewards measured from 60 days of CoinGecko prices.');
  });

  it('names the source of a staking rate: CoinGecko prices, or the DefiLlama 30 day fallback', () => {
    expect(stakingNote('CoinGecko price history, 60 days')).toBe(STAKING_NOTE);
    expect(stakingNote('DefiLlama, 30 day average')).toBe('Staking rate from DefiLlama, 30 day average.');
    expect(STAKING_NOTE_LLAMA).toBe('Staking rate from DefiLlama, 30 day average.');
    expect(stakingNote('DefiLlama')).toBeNull();
    const v = lst('d', 6.5);
    const llama = { ...v, rate: { ...v.rate, source: 'DefiLlama, 30 day average' } };
    const t = text(renderToStaticMarkup(createElement(RatesTable, { rows: [venueRow(llama)], caption: 'x' })));
    expect(t).toContain('Staking rate from DefiLlama, 30 day average.');
    expect(t).not.toContain(STAKING_NOTE);
  });
});

describe('CoinGecko credit under every data window, in every state', () => {
  const CG = 'href="https://www.coingecko.com/en/api"';
  it('Top yields and All rates carry it while loading, on error and when loaded', () => {
    for (const load of [{ state: 'loading' } as const, { state: 'error', error: 'x' } as const, ok(yields(MOCK_VENUES))]) {
      for (const html of [renderToStaticMarkup(createElement(TopYields, { load })), renderToStaticMarkup(createElement(RatesWindow, { load }))]) {
        expect(html).toContain(CG);
        expect(text(html)).toContain('Data by CoinGecko API');
      }
    }
    const rates = text(renderToStaticMarkup(createElement(RatesWindow, { load: { state: 'loading' }, pools: { state: 'loading' } })));
    expect(OUR_WORK).toBe('Rates shown are from data. yield0r is not responsible for losses. Do your own research.');
    expect(rates).toContain('Data by CoinGecko API and GeckoTerminal. Rates shown are from data. yield0r is not responsible for losses. Do your own research.');
    expect(rates).not.toMatch(/risk levels/);
    const loaded = renderToStaticMarkup(createElement(RatesWindow, { load: ok(yields(MOCK_VENUES)), pools: { state: 'loading' } }));
    expect(loaded).toContain('href="https://www.geckoterminal.com"');
    expect(text(loaded)).toContain('Updated ');
    expect(text(loaded)).not.toContain('Details names each source');
  });

  it('Your wallet carries it when holdings show', () => {
    const html = renderToStaticMarkup(createElement(WalletWindow, {
      address: MOCK_PORTFOLIO.address, mode: 'wallet', load: ok(MOCK_PORTFOLIO), venues: MOCK_VENUES, picker: null,
      onMove: () => undefined, onForget: () => undefined, onRetry: () => undefined, busy: false,
    }));
    expect(html).toContain(CG);
  });

  it('All rates with pools carries CoinGecko and GeckoTerminal, now that the pools page is gone', () => {
    for (const pools of [{ state: 'loading' } as const, ok<LpResponse>({ at: AT, pools: [], warnings: [] })]) {
      const html = renderToStaticMarkup(createElement(RatesWindow, { load: ok(yields(MOCK_VENUES)), pools }));
      expect(text(html)).toContain('Data by CoinGecko API and GeckoTerminal.');
      expect(html).toContain('href="https://www.geckoterminal.com"');
    }
  });
});

describe('footer', () => {
  it('has the legal line, the maker link and the CoinGecko credit before any data loads', () => {
    const html = renderToStaticMarkup(createElement(Footer, { credits: [] }));
    const t = text(html);
    expect(t).toContain(LEGAL);
    expect(LEGAL).toBe('yield0r is not responsible for any losses. Nothing here is financial advice. Use yield0r at your own risk.');
    expect(t).not.toContain('Rates change.');
    expect(t).not.toContain('This is not financial advice.');
    // The maker is a small button with a hand-drawn X mark; its name says it opens X in a new tab.
    expect(t).toContain('Created by @jjonlydown on X (opens in a new tab)');
    expect(html).toContain(`href="${MAKER_URL}" target="_blank" rel="noopener noreferrer"`);
    expect(html).toMatch(/<svg class="maker-x"[^>]*aria-hidden="true"/);
    expect(MAKER_URL).toBe('https://x.com/jjonlydown');
    expect(t).toContain('Data by CoinGecko API');
  });

  it('lists CoinGecko once even when the server names it too', () => {
    const html = renderToStaticMarkup(createElement(Footer, { credits: [{ label: 'Price data provided by CoinGecko', url: 'https://www.coingecko.com/en/api' }, { label: 'Yield data by DefiLlama', url: 'https://defillama.com/yields' }] }));
    expect((html.match(/coingecko\.com\/en\/api/g) ?? []).length).toBe(1);
    expect(text(html)).toContain('Yield data by DefiLlama');
  });
});

describe('home page', () => {
  const app = readFileSync(new URL('../src/components/app/App.tsx', import.meta.url), 'utf8');
  it('has no animation switch and keeps the order how it works, wallet, Top yields, All rates, still building', () => {
    expect(app).not.toMatch(/StopAnimations|Stop animations/);
    const at = (s: string) => app.indexOf(s);
    const lab = readFileSync(new URL('../src/components/lab/Lab.tsx', import.meta.url), 'utf8');
    for (const source of [app, lab]) {
      expect(source.match(/<HowItWorks\b/g)).toHaveLength(1);
      expect(source).toMatch(/<HowItWorks \/>\s*<WalletWindow\b/);
    }
    const order = ['<HowItWorks', '<WalletWindow', '<TopYields', '<RatesWindow', '<StillBuilding', '<Footer'].map(at);
    expect(order.every((n) => n > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const layout = readFileSync(new URL('../src/app/layout.tsx', import.meta.url), 'utf8');
    expect(layout).toContain('href="#compare-rates"');
    expect(readFileSync(new URL('../src/components/page/Header.tsx', import.meta.url), 'utf8')).not.toContain('Compare rates');
    expect(readFileSync(new URL('../src/components/rates/RatesWindow.tsx', import.meta.url), 'utf8')).toContain('titleId="compare-rates"');
  });
});
