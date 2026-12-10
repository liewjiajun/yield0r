// Staking rates CoinGecko cannot give come from DefiLlama's 30 day average (owner's decision, 10 Dec 2026).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { clearCache, prime, setBackgroundFetch } from '../src/lib/server/cache';
import { LLAMA_STAKING_PROJECTS, llamaStaking, llamaStakingRate, parseLlama, type LlamaRow } from '../src/lib/server/llama';
import { MAX_SANE_APY, MIN_SANE_APY } from '../src/lib/server/lst';
import { REGISTRY, regToken, WSOL } from '../src/lib/server/prices';
import { stakingVenue } from '../src/lib/server/venues';
import type { SeriesPoint } from '../src/lib/math';

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const AT = '2026-12-10T00:00:00.000Z';
const { rows } = parseLlama(fx('data-llama-staking.json'), AT);
const bySym = (s: string) => regToken(REGISTRY.tokens.find((t) => t.symbol === s)!.mint)!;
const SOURCE = 'DefiLlama, 30 day average';

/** 60 days of SOL and a coin whose ratio to SOL grows at `pct` a year, with optional noise. */
function charts(pct: number, noise = 0): { sol: SeriesPoint[]; coin: SeriesPoint[] } {
  const sol: SeriesPoint[] = [], coin: SeriesPoint[] = [];
  const t0 = Date.parse(AT) - 60 * 86_400_000;
  for (let i = 0; i <= 1440; i++) {
    const t = t0 + i * 3_600_000, p = 140 + 10 * Math.sin(i / 20);
    sol.push({ t, v: p });
    const wobble = noise ? 1 + noise * Math.sin(i * 1.7) * Math.cos(i / 9) : 1;
    coin.push({ t, v: p * 1.3 * wobble * Math.pow(1 + pct / 100, (i * 3_600_000) / (365 * 86_400_000)) });
  }
  return { sol, coin };
}

describe('staking rates from DefiLlama when CoinGecko cannot give one', () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in unit tests'));
  beforeAll(() => {
    clearCache();
    setBackgroundFetch(false);
    process.env.YIELD0R_CACHE_DIR = '/nonexistent-yield0r-test-cache';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(AT));
  });
  afterAll(() => {
    vi.useRealTimers();
    setBackgroundFetch(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('the fixture gives the 7 coins their observed 30 day averages', () => {
    const seen: Record<string, number> = { BNSOL: 4.65, dfdvSOL: 4.94, dSOL: 4.96, hSOL: 5.01, JSOL: 4.83, bbSOL: 4.90, bonkSOL: 4.89 };
    for (const [sym, mean] of Object.entries(seen)) {
      const t = bySym(sym);
      const l = llamaStaking(rows, t.symbol, WSOL);
      expect(l, sym).toBeDefined();
      expect(l!.project).toBe(LLAMA_STAKING_PROJECTS[sym]);
      expect(llamaStakingRate(l, MIN_SANE_APY, MAX_SANE_APY)!).toBeCloseTo(mean, 2);
      const v = stakingVenue(t, l, null, AT);
      expect(v.rateUnknown, sym).toBeUndefined();
      expect(v.rate.apy).toBeCloseTo(mean, 2);
    }
  });

  it('the issuer checks: JitoSOL 4.92, mSOL 5.17, bSOL 4.94', () => {
    for (const [sym, mean] of [['JitoSOL', 4.92], ['mSOL', 5.17], ['bSOL', 4.94]] as const) {
      expect(llamaStakingRate(llamaStaking(rows, sym, WSOL), MIN_SANE_APY, MAX_SANE_APY)!).toBeCloseTo(mean, 2);
    }
  });

  it('no row for gtSOL, MXSOL, stSOL or BGSOL', () => {
    for (const sym of ['gtSOL', 'MXSOL', 'stSOL', 'BGSOL']) expect(llamaStaking(rows, sym, WSOL), sym).toBeUndefined();
  });

  it('a coin CoinGecko has not loaded takes the mean, the exact source text and an info flag', () => {
    const t = bySym('BNSOL');
    const v = stakingVenue(t, llamaStaking(rows, t.symbol, WSOL), null, AT);
    expect(v.rate).toMatchObject({ rewardApy: 0, method: 'protocol', source: SOURCE, at: AT });
    expect(v.rate.apy).toBe(v.rate.baseApy);
    expect(v.rate.apy30dMean).toBe(v.rate.apy);
    expect(v.measured).toBeNull();
    expect(v.risk.some((f) => f.code === 'not-checked' && /being measured/.test(f.text))).toBe(true);
    const f = v.risk.find((x) => /DefiLlama's 30 day average/.test(x.text))!;
    expect(f).toMatchObject({ code: 'not-checked', level: 'info', source: 'DefiLlama' });
    expect(f.text).toBe("The staking rate shown for BNSOL is DefiLlama's 30 day average, 4.65%, because CoinGecko's price history could not give one.");
  });

  it('an untrusted CoinGecko measurement (stale history) takes the mean and keeps the "not used because" flag', () => {
    const t = bySym('dSOL');
    const { sol, coin } = charts(7);
    prime('cg:chart60:wrapped-solana', { prices: sol, marketCapUsd: null }, 1e9);
    prime(`cg:chart60:${t.coingeckoId}`, { prices: coin.filter((p) => p.t <= Date.parse(AT) - 51 * 86_400_000), marketCapUsd: null }, 1e9);
    const v = stakingVenue(t, llamaStaking(rows, t.symbol, WSOL), null, AT);
    expect(v.rate.source).toBe(SOURCE);
    expect(v.rate.apy).toBeCloseTo(4.96175, 5);
    expect(v.measured!.apy).toBeGreaterThan(0);
    expect(v.rateUnknown).toBeUndefined();
    expect(v.risk.some((f) => /is not used because CoinGecko's price history for it stops 51 days ago/.test(f.text))).toBe(true);
  });

  it('a trusted CoinGecko rate ignores DefiLlama', () => {
    const t = bySym('JitoSOL');
    const { sol, coin } = charts(7);
    prime('cg:chart60:wrapped-solana', { prices: sol, marketCapUsd: null }, 1e9);
    prime(`cg:chart60:${t.coingeckoId}`, { prices: coin, marketCapUsd: 9e8 }, 1e9);
    const v = stakingVenue(t, llamaStaking(rows, t.symbol, WSOL), null, AT);
    expect(v.rate.source).toBe('CoinGecko price history, 60 days');
    expect(v.rate.method).toBe('measured');
    expect(v.rate.apy).toBeCloseTo(7, 1);
    expect(v.risk.some((f) => /DefiLlama/.test(f.text))).toBe(false);
  });

  it('the right symbol under the wrong project is not used', () => {
    const real = llamaStaking(rows, 'hSOL', WSOL)!;
    const fake: LlamaRow = { ...real, project: 'someone-else', pool: 'fake' };
    expect(llamaStaking([fake], 'hSOL', WSOL)).toBeUndefined();
    const v = stakingVenue(bySym('hSOL'), llamaStaking([fake], 'hSOL', WSOL), null, AT);
    expect(v.rateUnknown).toBe(true);
    expect(v.rate.source).not.toBe(SOURCE);
  });

  it('a mean outside the band, a row under $1M, or a null mean leaves the coin not measured, never 0', () => {
    const real = llamaStaking(rows, 'hSOL', WSOL)!;
    const t = bySym('hSOL');
    const cases: LlamaRow[] = [
      { ...real, apyMean30d: MAX_SANE_APY + 0.5 },
      { ...real, apyMean30d: MIN_SANE_APY - 0.5 },
      { ...real, apyMean30d: Number.NaN },
      { ...real, tvlUsd: 999_999 },
      { ...real, apyMean30d: null },
    ];
    for (const r of cases) {
      expect(llamaStakingRate(r, MIN_SANE_APY, MAX_SANE_APY)).toBeNull();
      const v = stakingVenue(t, r, null, AT);
      expect(v.rateUnknown).toBe(true);
      expect(v.rate.source).not.toBe(SOURCE);
      expect(v.rate.apy30dMean).toBeNull();
      expect(v.risk.some((f) => /DefiLlama's 30 day average/.test(f.text))).toBe(false);
    }
  });

  it('bonkSOL at $4.4M passes the $1M gate', () => {
    expect(llamaStaking(rows, 'bonkSOL', WSOL)!.tvlUsd).toBeGreaterThan(1_000_000);
  });
});
