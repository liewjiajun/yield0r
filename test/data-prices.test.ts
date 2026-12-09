import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseJupPrices } from '../src/lib/server/jupiterPrice';
import { REGISTRY } from '../src/lib/server/prices';

// CoinGecko and GeckoTerminal are replaced; Jupiter runs for real against a fetch that serves the
// sample taken on 10 Dec 2026, so its parsing and batching are covered too.
const state = vi.hoisted(() => ({
  cg: {} as Record<string, { usd?: number; last_updated_at?: number }>,
  cgFails: false,
  gt: {} as Record<string, number>,
  gtCalls: [] as string[][],
}));
vi.mock('../src/lib/server/coingecko', async (orig) => ({
  ...(await orig<typeof import('../src/lib/server/coingecko')>()),
  cgSimplePrices: async () => { if (state.cgFails) throw new Error('CoinGecko down'); return state.cg; },
}));
vi.mock('../src/lib/server/geckoterminal', async (orig) => ({
  ...(await orig<typeof import('../src/lib/server/geckoterminal')>()),
  gtTokenPrices: async (mints: string[]) => { state.gtCalls.push(mints); return state.gt; },
}));

const jupSample = JSON.parse(readFileSync(new URL('./fixtures/data-jup-price-v3.json', import.meta.url), 'utf8')) as Record<string, { usdPrice: number }>;
const tok = (symbol: string) => REGISTRY.tokens.find((t) => t.symbol === symbol)!;
const DSOL = tok('dSOL'), JITO = tok('JitoSOL'), USDC = tok('USDC');
const nowS = () => Math.floor(Date.now() / 1000);

let jupBody: unknown = jupSample;
let jupFails = false;
let jupUrls: string[] = [];

async function load() {
  vi.resetModules();
  return (await import('../src/lib/server/prices')).getPricesUsd;
}

beforeEach(() => {
  state.cg = {}; state.cgFails = false; state.gt = {}; state.gtCalls = [];
  jupBody = jupSample; jupFails = false; jupUrls = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    jupUrls.push(String(url));
    if (jupFails) throw new Error('Jupiter down');
    return new Response(JSON.stringify(jupBody), { status: 200 });
  });
});
afterEach(() => vi.restoreAllMocks());

describe('getPricesUsd: CoinGecko, then Jupiter, then GeckoTerminal', () => {
  it('uses a fresh CoinGecko price and asks nobody else', async () => {
    state.cg = { [JITO.coingeckoId!]: { usd: 91.5, last_updated_at: nowS() - 60 } };
    const p = await (await load())([JITO.mint]);
    expect(p[JITO.mint]).toMatchObject({ usd: 91.5, source: 'CoinGecko' });
    expect(jupUrls).toHaveLength(0);
    expect(state.gtCalls).toHaveLength(0);
  });

  it('a stale CoinGecko price falls to Jupiter', async () => {
    state.cg = { [DSOL.coingeckoId!]: { usd: 68.05, last_updated_at: nowS() - 51 * 86_400 } };
    state.gt = { [DSOL.mint]: 68.05 };
    const p = await (await load())([DSOL.mint]);
    expect(p[DSOL.mint].source).toBe('Jupiter');
    expect(p[DSOL.mint].usd).toBe(jupSample[DSOL.mint].usdPrice);
    expect(jupUrls[0]).toContain('lite-api.jup.ag/price/v3?ids=');
    expect(state.gtCalls).toHaveLength(0);
  });

  it('a mint Jupiter does not know falls to GeckoTerminal', async () => {
    state.cgFails = true;
    jupBody = { [JITO.mint]: jupSample[JITO.mint] };
    state.gt = { [DSOL.mint]: 68.05 };
    const p = await (await load())([JITO.mint, DSOL.mint]);
    expect(p[JITO.mint].source).toBe('Jupiter');
    expect(p[DSOL.mint]).toMatchObject({ usd: 68.05, source: 'GeckoTerminal' });
    expect(state.gtCalls).toEqual([[DSOL.mint]]);
  });

  it('a failed Jupiter call falls to GeckoTerminal', async () => {
    jupFails = true;
    state.gt = { [DSOL.mint]: 68.05 };
    const p = await (await load())([DSOL.mint]);
    expect(p[DSOL.mint]).toMatchObject({ usd: 68.05, source: 'GeckoTerminal' });
  });

  it('a zero or non number usdPrice is ignored', async () => {
    jupBody = { [DSOL.mint]: { usdPrice: 0 }, [JITO.mint]: { usdPrice: '76.2' }, [USDC.mint]: { usdPrice: null } };
    state.cgFails = true;
    state.gt = { [JITO.mint]: 90 };
    const p = await (await load())([DSOL.mint, JITO.mint, USDC.mint]);
    expect(p[JITO.mint]).toMatchObject({ usd: 90, source: 'GeckoTerminal' });
    expect(DSOL.mint in p).toBe(false);
    expect(USDC.mint in p).toBe(false);
  });

  it('a mint with no price anywhere is missing, never 0', async () => {
    state.cgFails = true;
    jupBody = {};
    const p = await (await load())([DSOL.mint]);
    expect(p).toEqual({});
    expect(p[DSOL.mint]).toBeUndefined();
  });

  it('asks Jupiter for at most 40 mints in one call', async () => {
    state.cgFails = true;
    jupBody = {};
    const mints = REGISTRY.tokens.map((t) => t.mint).concat(Array.from({ length: 50 }, (_, i) => `unknown${i}`));
    await (await load())(mints);
    expect(jupUrls.length).toBeGreaterThan(1);
    for (const u of jupUrls) expect(new URL(u).searchParams.get('ids')!.split(',').length).toBeLessThanOrEqual(40);
  });
});

describe('parseJupPrices', () => {
  it('reads every mint in the 10 Dec 2026 sample and keeps only finite prices above zero', () => {
    const p = parseJupPrices(jupSample);
    expect(Object.keys(p)).toEqual(Object.keys(jupSample));
    expect(p[DSOL.mint]).toBe(jupSample[DSOL.mint].usdPrice);
    expect(parseJupPrices({ a: { usdPrice: -1 }, b: { usdPrice: Infinity }, c: null, d: {} })).toEqual({});
    expect(parseJupPrices(null)).toEqual({});
  });
});
