import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { clearCache, prime, setBackgroundFetch } from '../src/lib/server/cache';
import { parsePools, parseTokenInfo } from '../src/lib/server/geckoterminal';
import { parseEarnTokens, type JupEarnToken } from '../src/lib/server/jupiterLend';
import { listedReserves, parseReserves } from '../src/lib/server/kamino';
import { LLAMA_APP_URLS, llamaJupiter, llamaStaking, parseLlama, sameMarket, watchRows, type LlamaRow } from '../src/lib/server/llama';
import { REGISTRY, regToken } from '../src/lib/server/prices';
import { jupiterVenue, kaminoVenue, stack, stakingVenue, watchVenue } from '../src/lib/server/venues';
import type { SeriesPoint } from '../src/lib/math';

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const AT = '2026-12-03T00:00:00.000Z';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const WSOL = 'So11111111111111111111111111111111111111112';
const JITO = 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn';
const { rows } = parseLlama(fx('llama-solana-slim.json'), AT);
const sentence = /^[A-Z$0-9].*\d.*\.$/;

/** 60 days of JitoSOL that is SOL's chart times a ratio growing at 7% a year. */
function chartsAt7pct(): { sol: SeriesPoint[]; jito: SeriesPoint[] } {
  const sol: SeriesPoint[] = [], jito: SeriesPoint[] = [];
  const t0 = Date.parse(AT) - 60 * 86_400_000;
  for (let i = 0; i <= 1440; i++) {
    const t = t0 + i * 3_600_000, p = 140 + 10 * Math.sin(i / 20);
    sol.push({ t, v: p });
    jito.push({ t, v: p * 1.3 * Math.pow(1.07, (i * 3_600_000) / (365 * 86_400_000)) });
  }
  return { sol, jito };
}

describe('venue builders', () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in unit tests'));
  afterAll(() => {
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
  beforeAll(() => {
    clearCache();
    setBackgroundFetch(false);
    process.env.YIELD0R_CACHE_DIR = '/nonexistent-yield0r-test-cache';
  });
  afterAll(() => setBackgroundFetch(true));

  it('Jupiter venue: protocol rate, DefiLlama mean, flags as sentences, not-checked while loading', () => {
    const vaults = parseEarnTokens(fx('jup-earn-tokens.json') as JupEarnToken[], AT);
    const usdc = vaults.find((v) => v.assetMint === USDC)!;
    const v = jupiterVenue(usdc, llamaJupiter(rows, USDC));
    expect(v.id).toBe(`jupiter-lend:${USDC}`);
    expect(v.rate.apy30dMean).toBeCloseTo(4.63098, 5);
    expect(v.apyChange1d).toBeCloseTo(-0.15605, 5);
    expect(v.actionable).toBe(true);
    expect(v.risk.some((f) => f.code === 'not-checked')).toBe(true);
    for (const f of v.risk) expect(f.text).toMatch(sentence);
  });

  it('Kamino venue: small pool flag for USDS at $2.8M is not listed; USDC is', () => {
    const listed = listedReserves(parseReserves('7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF', fx('kamino-main-reserves.json'), AT));
    const usdc = kaminoVenue(listed.find((r) => r.reserve === 'D6q6wuQSrifJKZYpR1M8R4YawnLDtDsMmWM1NbBmgJ59')!, undefined)!;
    expect(usdc.kamino!.reserve).toBe('D6q6wuQSrifJKZYpR1M8R4YawnLDtDsMmWM1NbBmgJ59');
    expect(usdc.receipt).toBeNull();
    expect(usdc.url).toContain('D6q6wuQSrifJKZYpR1M8R4YawnLDtDsMmWM1NbBmgJ59');
  });

  it('staking venue with no history yet: marked as not measured, and a flag says it is being measured', () => {
    const t = regToken(JITO)!;
    const v = stakingVenue(t, llamaStaking(rows, 'JitoSOL', WSOL), null, null);
    expect(v.rateUnknown).toBe(true);
    expect(v.rate.apy).toBe(0);
    expect(v.measured).toBeNull();
    expect(v.deposit.mint).toBe(WSOL);
    expect(v.receipt!.mint).toBe(JITO);
    expect(v.risk.find((f) => f.code === 'not-checked' && /being measured/.test(f.text))).toBeDefined();
  });

  it('staking venue with history: measured rate, info dip, exit money without the fake pool', () => {
    // The sample's fake pools were made on 1 and 2 Dec 2026 and this test gives them a listed coin, so only their
    // age keeps them out. The clock is held at the day the sample was taken, or the test passes or fails by date.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(AT));
    const { sol, jito } = chartsAt7pct();
    prime('cg:chart60:wrapped-solana', { prices: sol, marketCapUsd: null }, 1e9);
    prime('cg:chart60:jito-staked-sol', { prices: jito, marketCapUsd: 9e8 }, 1e9);
    prime(`gt:pools:${JITO}`, parsePools(fx('gt-token-pools-sol.json')).map((p) => ({ ...p, baseMint: JITO })), 1e9);
    prime(`gt:info:${JITO}`, { ...parseTokenInfo(JITO, fx('gt-token-info-jitosol.json')), website: 'https://www.jito.network' }, 1e9);
    const v = stakingVenue(regToken(JITO)!, undefined, 'https://www.jito.network', AT);
    expect(v.rate.method).toBe('measured');
    expect(v.rate.source).toBe('CoinGecko price history, 60 days');
    expect(v.rate.apy).toBeCloseTo(7, 1);
    expect(v.tvlUsd).toBe(9e8);
    const dip = v.risk.find((f) => f.code === 'lst-dip')!;
    expect(dip.level).toBe('info');
    const exit = v.risk.find((f) => f.code === 'thin-exit')!;
    expect(exit.text).not.toMatch(/\$\d(\.\d)?B/);
    expect(v.risk.some((f) => f.code === 'not-checked')).toBe(false);
    for (const f of v.risk) expect(f.text).toMatch(sentence);
    vi.useRealTimers();
  });

  it('staking venue whose CoinGecko history stops 51 days ago: not measured, and the flag says so', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(AT));
    const dsol = regToken(REGISTRY.tokens.find((t) => t.symbol === 'dSOL')!.mint)!;
    const { sol, jito } = chartsAt7pct();
    prime(`cg:chart60:${dsol.coingeckoId}`, { prices: jito.filter((p) => p.t <= Date.parse(AT) - 51 * 86_400_000), marketCapUsd: null }, 1e9);
    const v = stakingVenue(dsol, undefined, null, AT);
    expect(sol.length).toBe(1441);
    expect(v.rateUnknown).toBe(true);
    expect(v.measured!.apy).toBeGreaterThan(0);
    const why = v.risk.find((f) => f.code === 'not-checked' && /staking rate/.test(f.text))!;
    expect(why.text).toBe("The measured staking rate of dSOL is not used because CoinGecko's price history for it stops 51 days ago.");
    expect(why.value).toBe(51);
    vi.useRealTimers();
  });

  it('Kamino staking coin: rate stacks staking and lending', () => {
    const listed = listedReserves(parseReserves('7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF', fx('kamino-main-reserves.json'), AT));
    const r = listed.find((x) => x.mint === JITO)!;
    const v = kaminoVenue(r, undefined)!;
    expect(v.measured!.apy).toBeCloseTo(7, 1);
    expect(v.rate.apy).toBeCloseTo(stack(v.measured!.apy, r.rate.apy), 9);
    expect(v.rate.source).toMatch(/^Staking yield from CoinGecko price history, 60 days, plus Kamino/);
  });

  it('lists a pool once when DefiLlama carries it under two names', () => {
    const row = (pool: string, project: string, apy: number, tvlUsd: number, mint = USDC): LlamaRow => ({
      pool, project, symbol: 'X', poolMeta: null, tvlUsd, apy, apyBase: apy, apyReward: null, apyMean30d: null, apyPct1D: null,
      stablecoin: true, exposure: 'single', underlyingTokens: [mint],
    });
    const a = row('a', 'curator-one', 9.07937, 107_283_165), b = row('b', 'kamino-lend', 9.07702, 107_295_196);
    const other = row('c', 'kamino-lend', 8.00419, 38_258_098), otherCoin = row('d', 'x', 9.07937, 107_283_165, WSOL);
    expect(sameMarket(a, b)).toBe(true);
    expect(sameMarket(a, other)).toBe(false);
    expect(sameMarket(a, otherCoin)).toBe(false);
    expect(watchRows([a, b, other, otherCoin], (m) => regToken(m) !== undefined, new Set()).map((r) => r.pool)).toEqual(['b', 'd', 'c']);
  });

  it('watch venue: compare only, DefiLlama as source', () => {
    const w = watchRows(rows, (m) => regToken(m) !== undefined, new Set());
    const v = watchVenue(w[0], AT)!;
    expect(v.protocol).toBe('watch');
    expect(v.actionable).toBe(false);
    expect(v.rate.source).toBe('DefiLlama');
    expect(v.url).toMatch(/^https:\/\/defillama\.com\/yields\/pool\//);
  });

  it('watch venue: links to the protocol app when its DefiLlama slug is listed, else to the DefiLlama pool', () => {
    const w = watchRows(rows, (m) => regToken(m) !== undefined, new Set());
    const listed = w.find((r) => r.project === 'jupiter-lend')!;
    const other = w.find((r) => !Object.hasOwn(LLAMA_APP_URLS, r.project))!;
    expect(watchVenue(listed, AT)!.url).toBe('https://jup.ag/lend/earn');
    expect(watchVenue(other, AT)!.url).toBe(`https://defillama.com/yields/pool/${other.pool}`);
  });
});
