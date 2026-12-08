// The /pools view, rendered to HTML from typed sample rows. Sample rows live only in this test: the real
// page shows nothing but /api/lps. Pool addresses here start with "sample" so none can be taken for a real pool.
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { LpPool, LpResponse } from '../src/lib/lp-types';
import type { Load } from '../src/lib/client/load';
import { PoolRow } from '../src/components/pools/PoolRow';
import { PoolsWindow } from '../src/components/pools/PoolsWindow';
import { PoolsLink } from '../src/components/pools/PoolsLink';
import { poolCredits, safeUrl } from '../src/components/pools/credits';
import { TIP } from '../src/lib/client/tips';
import {
  FEE_WINDOW, MISSING, NO_FILTER, applyFilter, dexOptions, feeWindowLine, feeYieldPct, matches, readResponse, signedPercent, sortPools, usdExact, usdSize, vsHolding,
} from '../src/components/pools/view';

// Times are shown in the reader's clock, so this file fixes the zone to Singapore before any date is
// formatted and puts it back afterwards for the other test files.
vi.stubEnv('TZ', 'Asia/Singapore');
afterAll(() => {
  vi.unstubAllEnvs();
});

const AT = '2026-12-04T06:00:00.000Z';
const NOW = Date.parse(AT) + 4 * 60_000;
const SOL = { mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL' };
const JITO = { mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', symbol: 'JitoSOL' };
const USDC = { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC' };
const USDT = { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT' };
const GT = 'GeckoTerminal';

function pool(over: Partial<LpPool>): LpPool {
  return {
    address: 'sample-pool', dex: 'Orca', tokenA: JITO, tokenB: SOL, kind: 'concentrated',
    tvlUsd: null, volume24hUsd: null, fee24hUsd: null, rewardAprPct: null, poolFeePct: null,
    source: GT, sourceUrl: 'https://www.geckoterminal.com/solana/pools/sample-pool', at: AT, comparison: null, ...over,
  };
}

const FULL = pool({
  address: 'sample-full', dex: 'Raydium', tokenA: SOL, tokenB: USDC, kind: 'full',
  tvlUsd: 12_340_000, volume24hUsd: 3_100_000, fee24hUsd: 7750.5, poolFeePct: 0.25, rewardAprPct: 0,
  createdAt: '2025-01-10T00:00:00.000Z', priceChange24hPct: -1.234, buys24h: 1520, sells24h: 0, buyers24h: null,
  sellers24h: 410, volume1hUsd: 120_000, tokenAPriceUsd: 138.42, tokenBPriceUsd: 0.99981,
  comparison: { startAt: '2026-11-04T06:00:00.000Z', endAt: '2026-12-04T05:00:00.000Z', priceEffectPct: -0.42, source: 'yield0r model using CoinGecko USD price history' },
});
const CONC = pool({ address: 'sample-conc', tvlUsd: 5_000_000, volume24hUsd: 900_000, fee24hUsd: 90, poolFeePct: 0.01 });
const OTHER = pool({ address: 'sample-other', dex: 'Meteora', tokenA: USDC, tokenB: USDT, kind: 'other', tvlUsd: 40_000_000, volume24hUsd: null });
const FULL_NONE = pool({ address: 'sample-full-none', dex: 'Raydium', tokenA: JITO, tokenB: SOL, kind: 'full', tvlUsd: 800 });

const ok = (data: LpResponse): Load<LpResponse> => ({ state: 'ok', data });
const card = (p: LpPool) => renderToStaticMarkup(createElement('table', null, createElement(PoolRow, { pool: p, now: NOW })));
/** The visible row only, without the folded details row under it. */
const row = (p: LpPool) => card(p).split('<tr class="pool-body-row"')[0];
const win = (load: Load<LpResponse>) => renderToStaticMarkup(createElement(PoolsWindow, { load, onRetry: () => undefined, now: NOW }));
/** Visible text. Tooltip boxes are left out here and checked on their own. */
const text = (html: string) => html.replace(/<span[^>]*role="tooltip"[^>]*>[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

describe('pool view helpers', () => {
  it('never turns a missing value into zero, and shows a real zero as zero', () => {
    for (const f of [usdSize, usdExact, signedPercent]) {
      expect(f(null)).toBeNull();
      expect(f(undefined)).toBeNull();
      expect(f(Number.NaN)).toBeNull();
      expect(f(Number.POSITIVE_INFINITY)).toBeNull();
    }
    expect(usdExact(0)).toBe('$0.00');
    expect(signedPercent(0)).toBe('0.00%');
    expect(signedPercent(-0.0001)).toBe('0.00%');
    expect(signedPercent(1.5)).toBe('+1.50%');
    expect(usdSize(12_340_000)).toBe('$12.3M');
    expect(usdSize(840_000)).toBe('$840K');
  });

  it('computes fee yield only from a real fee and a real liquidity above zero', () => {
    expect(feeYieldPct({ fee24hUsd: 100, tvlUsd: 365_000 })).toBeCloseTo(10, 10);
    expect(feeYieldPct({ fee24hUsd: 0, tvlUsd: 1000 })).toBe(0);
    expect(feeYieldPct({ fee24hUsd: null, tvlUsd: 1000 })).toBeNull();
    expect(feeYieldPct({ fee24hUsd: 100, tvlUsd: null })).toBeNull();
    expect(feeYieldPct({ fee24hUsd: 100, tvlUsd: 0 })).toBeNull();
    expect(feeYieldPct({ fee24hUsd: 100, tvlUsd: -5 })).toBeNull();
    expect(feeYieldPct({ fee24hUsd: Number.NaN, tvlUsd: 1000 })).toBeNull();
    expect(feeYieldPct({ fee24hUsd: 100, tvlUsd: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it('uses the one rule of lpFeeYield: 24 hours first, 7 days only without a 24 hour figure', () => {
    expect(feeYieldPct({ fee24hUsd: 100, fee7dUsd: 7_000, tvlUsd: 365_000 })).toBeCloseTo(10, 10);
    expect(feeYieldPct({ fee24hUsd: null, fee7dUsd: 700, tvlUsd: 36_500 })).toBeCloseTo(100, 10);
    expect(feeYieldPct({ fee24hUsd: null, fee7dUsd: null, tvlUsd: 36_500 })).toBeNull();
    expect(feeYieldPct({ fee24hUsd: null, fee7dUsd: 700, tvlUsd: 0 })).toBeNull();
    expect(FEE_WINDOW).toContain('last 24 hours');
  });

  it('names the window in Details, and adds the 7 day figure only under a 24 hour headline', () => {
    expect(feeWindowLine({ fee24hUsd: 500, fee7dUsd: 700, tvlUsd: 36_500 })).toBe(
      'Fee yield from the last 24 hours of fees over pool size, as a yearly rate. Over the last 7 days it was 100.00%.',
    );
    expect(feeWindowLine({ fee24hUsd: 500, fee7dUsd: null, tvlUsd: 36_500 })).toBe('Fee yield from the last 24 hours of fees over pool size, as a yearly rate.');
    expect(feeWindowLine({ fee24hUsd: null, fee7dUsd: 700, tvlUsd: 36_500 })).toBe('Fee yield from the last 7 days of fees over pool size, as a yearly rate.');
    expect(feeWindowLine({ fee24hUsd: null, fee7dUsd: null, tvlUsd: 36_500 })).toBe('Fee yield: not reported, because the source gave no fee figure or no pool size.');
    expect(feeWindowLine({ fee24hUsd: 5, fee7dUsd: 0, tvlUsd: 1000 })).toContain('Over the last 7 days it was 0.00%.');
  });

  it('orders by fee yield by default, highest first, with unknown fee yield last', () => {
    expect(NO_FILTER.order).toBe('fee');
    const high = pool({ address: 'sample-high', tvlUsd: 1000, fee24hUsd: 10 });
    const low = pool({ address: 'sample-low', tvlUsd: 1000, fee24hUsd: 1 });
    const noFee = pool({ address: 'sample-nofee', tvlUsd: 9_000_000, fee24hUsd: null });
    const noTvl = pool({ address: 'sample-zero-tvl', tvlUsd: 0, fee24hUsd: 50 });
    const got = applyFilter([noFee, low, noTvl, high], NO_FILTER).map((p) => p.address);
    expect(got.slice(0, 2)).toEqual(['sample-high', 'sample-low']);
    expect(got.slice(2).sort()).toEqual(['sample-nofee', 'sample-zero-tvl']);
  });

  it('sorts missing liquidity and volume after every known value', () => {
    const rows = [FULL_NONE, pool({ address: 'sample-nil', tvlUsd: null }), OTHER, FULL];
    expect(sortPools(rows, 'liquidity').map((p) => p.address)).toEqual(['sample-other', 'sample-full', 'sample-full-none', 'sample-nil']);
    expect(sortPools(rows, 'volume')[0].address).toBe('sample-full');
  });

  it('searches pair, exchange, mint and pool address, and filters by exchange and design', () => {
    const all = [FULL, CONC, OTHER, FULL_NONE];
    expect(matches(FULL, 'sol usdc')).toBe(true);
    expect(matches(FULL, 'SOL/USDC')).toBe(true);
    expect(matches(FULL, 'raydium')).toBe(true);
    expect(matches(FULL, 'EPjFWdd5')).toBe(true);
    expect(matches(FULL, 'sample-full')).toBe(true);
    expect(matches(FULL, 'usdt')).toBe(false);
    expect(applyFilter(all, { q: '', dex: 'Raydium', kind: '', order: 'pair' }).map((p) => p.address)).toEqual(['sample-full-none', 'sample-full']);
    expect(applyFilter(all, { q: 'jitosol', dex: '', kind: 'concentrated', order: 'liquidity' }).map((p) => p.address)).toEqual(['sample-conc']);
    expect(dexOptions(all)).toEqual([{ dex: 'Meteora', n: 1 }, { dex: 'Orca', n: 1 }, { dex: 'Raydium', n: 2 }]);
  });

  it('uses a modelled price effect only for full range pools that carry one', () => {
    expect(vsHolding(FULL).k).toBe('modelled');
    expect(vsHolding(FULL_NONE).k).toBe('full-none');
    expect(vsHolding(CONC).k).toBe('concentrated');
    expect(vsHolding({ ...CONC, comparison: FULL.comparison }).k).toBe('concentrated');
    expect(vsHolding({ ...OTHER, comparison: FULL.comparison }).k).toBe('other');
    expect(vsHolding({ ...FULL, comparison: { ...FULL.comparison!, startAt: 'not a date' } }).k).toBe('full-none');
  });

  it('rejects a response it cannot read and leaves out incomplete rows with a note', () => {
    expect(readResponse(null).ok).toBe(false);
    expect(readResponse({ at: AT, pools: 'x', warnings: [] }).ok).toBe(false);
    const r = readResponse({ at: AT, pools: [FULL, { ...CONC, tokenB: { mint: '', symbol: 'SOL' } }, { ...OTHER, kind: 'stable' }, { ...CONC, at: 'later' }], warnings: ['A source was slow.'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.pools.map((p) => p.address)).toEqual(['sample-full']);
    expect(r.data.warnings).toEqual(['A source was slow.', '3 pools were left out because the data for them was incomplete.']);
  });

  it('credits GeckoTerminal and CoinGecko only when a loaded row names them, and links only https', () => {
    expect(poolCredits({ at: AT, pools: [], warnings: [] })).toEqual([]);
    expect(poolCredits({ at: AT, pools: [CONC], warnings: [] }).map((c) => c.label)).toEqual(['On-chain data powered by GeckoTerminal']);
    expect(poolCredits({ at: AT, pools: [FULL], warnings: [] }).map((c) => c.label)).toEqual([
      'On-chain data powered by GeckoTerminal',
      'Price data provided by CoinGecko',
    ]);
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('http://example.com')).toBeNull();
    expect(safeUrl('https://www.geckoterminal.com/solana/pools/x')).toBe('https://www.geckoterminal.com/solana/pools/x');
  });
});

describe('pool row and its details', () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in UI tests'));
  afterAll(() => {
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('shows one short row: pair, exchange, fee yield, liquidity, volume and incentives, with no notes or badges', () => {
    const r = text(row(FULL));
    expect(r).toContain('SOL / USDC Raydium');
    expect(r).toContain('22.92% $12.3M $3.1M 0.00% Details');
    expect(r).not.toMatch(/compare only|Full range|Concentrated|Paid to the whole pool|Source:/);
  });

  it('keeps the fee rate, fees apart from incentives, the design, source and time in the details', () => {
    const t = text(card(FULL));
    expect(t).toContain('Pool design Full range.');
    expect(t).toContain('Fee per trade 0.25%');
    expect(t).toContain('Trading fees, 24 hours $7,750.50');
    expect(t).toContain('Paid to the whole pool, not to you.');
    expect(t).toContain('Incentives 0.00%');
    expect(t).not.toContain('Annualised. Not fees.');
    expect(t).toContain('Source: GeckoTerminal, read 4 Dec 2026, 14:00 GMT+8 (4 minutes ago).');
    expect(card(FULL)).toContain('href="https://www.geckoterminal.com/solana/pools/sample-pool"');
  });

  it('says Not reported for every missing figure and never prints a zero for it', () => {
    const r = text(row(pool({ address: 'sample-empty' })));
    expect(r).toContain(`${MISSING} ${MISSING} ${MISSING} ${MISSING} Details`);
    const t = text(card(pool({ address: 'sample-empty' })));
    expect(t).toContain(`Fee per trade ${MISSING}`);
    expect(t).toContain(`Trading fees, 24 hours ${MISSING}`);
    expect(t).toContain(`Incentives ${MISSING}`);
    expect(t).not.toMatch(/\$0(\.00)?\b|\b0\.00%/);
    expect(card(pool({ address: 'sample-empty' }))).toContain(`>${TIP.notReported}</span>`);
  });

  it('gives a full range pool with a model only the price effect, dated, sourced and without fees or incentives', () => {
    const t = text(card(FULL));
    expect(t).toContain('Net return: Not measured');
    expect(t).toContain('modelled');
    expect(t).toContain('Price effect only: -0.42%');
    expect(t).toContain('from 4 Nov 2026, 14:00 GMT+8 to 4 Dec 2026, 13:00 GMT+8.');
    expect(t).toContain('It leaves out fees and incentives, so it is not a net return.');
    expect(t).toContain('Source: yield0r model using CoinGecko USD price history.');
  });

  it('states for a concentrated pool that no range is selected and no estimate is available', () => {
    const t = text(card({ ...CONC, comparison: FULL.comparison }));
    expect(t).toContain('Net return: Not measured');
    expect(t).toContain('No price range is selected here, so no estimate is available.');
    expect(t).toContain('how long the price stays inside it');
    expect(t).not.toContain('Price effect only');
  });

  it('assumes no model where none came back or the design is unknown', () => {
    const none = text(card(FULL_NONE));
    expect(none).toContain('Net return: Not measured');
    expect(none).toContain('No modelled price effect is available for this pool');
    expect(none).not.toContain('Price effect only');
    const other = text(card({ ...OTHER, comparison: FULL.comparison }));
    expect(other).toContain('The pool design is not identified, so no single model fits it.');
    expect(other).not.toContain('Price effect only');
  });

  it('keeps the details folded, with every supplied fact, missing ones named, and the exact pool ID', () => {
    const html = card(FULL);
    expect(html).toMatch(/<tr class="pool-body-row" id="[^"]+" hidden="">/);
    expect(html).toContain('aria-expanded="false"');
    const t = text(html);
    expect(t).toContain('SOL price $138.42');
    expect(t).toContain('USDC price $0.9998');
    expect(t).toContain('SOL price change, 24 hours -1.23%');
    expect(t).toContain('It is not what providing liquidity earned.');
    expect(t).toContain('Volume, last hour $120K');
    expect(t).toContain('Swaps buying and selling SOL, 24 hours 1,520 and 0');
    expect(t).toContain(`Buyers and sellers of SOL, 24 hours ${MISSING} and 410`);
    expect(t).toContain('Pool created 10 Jan 2025, 08:00 GMT+8 693 days before this reading.');
    expect(t).toContain('Pool ID sample-full');
    expect(t).toContain(`SOL coin address ${SOL.mint}`);
    expect(t).toContain(`USDC coin address ${USDC.mint}`);
    const bare = text(card(CONC));
    expect(bare).toContain(`JitoSOL price ${MISSING}`);
    expect(bare).toContain(`Pool created ${MISSING}`);
    expect(bare).toContain(`Volume, last hour ${MISSING}`);
  });

  it('has no wallet, deposit or move control and does not load the price history before a click', () => {
    const html = card(FULL);
    expect(text(html)).not.toMatch(/\b(deposit|withdraw|connect|approve|move it|sign|wallet)\b/i);
    expect(html.match(/<button(?![^>]*class="tip-)/g)?.length).toBe(1);
    expect(text(html)).toContain('Details for SOL / USDC on Raydium');
    expect(html).not.toContain('Show 30 day');
  });
});

describe('pools window states', () => {
  it('loading, error and empty each say what is happening, with the right live role', () => {
    const l = win({ state: 'loading' });
    expect(l).toContain('role="status"');
    expect(text(l)).toContain('Fetching liquidity pools.');
    expect(l).toContain('class="skel-row"');
    const e = win({ state: 'error', error: 'The yield0r server did not answer.' });
    expect(e).toContain('role="alert"');
    expect(text(e)).toContain('The pools could not be loaded. The yield0r server did not answer. Try again');
    const z = text(win(ok({ at: AT, pools: [], warnings: ['GeckoTerminal answered with status 429.'] })));
    expect(z).toContain('Notes (1) GeckoTerminal answered with status 429.');
    expect(z).toContain('No pools came back this time.');
    expect(z).toContain('Check again');
  });

  it('explains pool fees, shows the list time, credits the sources and offers filters', () => {
    const html = win(ok({ at: AT, pools: [FULL, CONC, OTHER], warnings: [] }));
    const t = text(html);
    expect(t).toContain('For comparison only: yield0r cannot put coins in a pool.');
    expect(t).toContain(FEE_WINDOW);
    for (const tip of [TIP.feeYield, TIP.liquidity, TIP.incentives]) expect(html).toContain(`>${tip.replace(/'/g, '&#x27;')}</span>`);
    expect(t).not.toContain('Liquidity is the value of both coins');
    expect(t).toContain('How to read these figures');
    expect(t).toContain('More filters');
    expect(t).toContain('Trading fees are paid to the whole pool and shared by everyone in it. They are not your income.');
    expect(t).toContain('kept out of the rates and wallet totals');
    expect(t).toContain('List read 4 Dec 2026, 14:00 GMT+8 (4 minutes ago).');
    expect(html).toContain('href="https://www.geckoterminal.com"');
    expect(html).toContain('href="https://www.coingecko.com/en/api"');
    expect(t).toContain('3 of 3 pools match.');
    expect(html).toContain('role="search"');
    for (const label of ['Find a coin, pair or exchange', 'Exchange', 'Pool design', 'Order']) expect(t).toContain(label);
    expect(t).toContain('All exchanges (3)');
    expect(html.indexOf('sample-full')).toBeLessThan(html.indexOf('sample-conc'));
    expect(html.indexOf('sample-conc')).toBeLessThan(html.indexOf('sample-other'));
  });

  it('shows the first twelve pools and a button for the rest', () => {
    const many = Array.from({ length: 15 }, (_, i) => pool({ address: `sample-${String(i).padStart(2, '0')}`, tvlUsd: 1000 * (i + 1) }));
    const html = win(ok({ at: AT, pools: many, warnings: [] }));
    expect((html.match(/class="pool-row"/g) ?? []).length).toBe(12);
    expect(text(html)).toContain('Show all 15');
  });
});

describe('homepage link and the page itself', () => {
  it('links from the rates to /pools and from /pools back to the rates', () => {
    const html = renderToStaticMarkup(createElement(PoolsLink));
    expect(html).toContain('href="/pools"');
    expect(text(html)).toContain('Compare pools');
    expect(text(html)).toContain('See every pool with its fees and volume.');
    const app = readFileSync(new URL('../src/components/app/App.tsx', import.meta.url), 'utf8');
    expect(app.indexOf('<RatesWindow')).toBeLessThan(app.indexOf('<PoolsLink />'));
    const page = readFileSync(new URL('../src/components/pools/PoolsPage.tsx', import.meta.url), 'utf8');
    expect(page).toContain('href="/#compare-rates"');
  });

  it('reads only /api/lps, once, with no timer and no sample data', () => {
    const dir = new URL('../src/components/pools/', import.meta.url);
    const mine = ['usePools.ts', 'view.ts', 'credits.ts', 'PoolRow.tsx', 'PoolDetails.tsx', 'PoolFilters.tsx', 'PoolsWindow.tsx', 'PoolsPage.tsx', 'PoolsLink.tsx'];
    expect(readdirSync(dir)).toEqual(expect.arrayContaining(mine));
    const src = mine.map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
    expect(src).not.toMatch(/setInterval|setTimeout|client\/mock/);
    expect(src).not.toMatch(/useWallet|signAllTransactions|\/api\/move|\/api\/portfolio/);
    const hook = readFileSync(new URL('usePools.ts', dir), 'utf8');
    expect(hook.match(/getJson/g)?.length).toBe(2);
    expect(hook).toContain('"/api/lps"');
  });
});
