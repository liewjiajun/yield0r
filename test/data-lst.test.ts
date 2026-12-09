import { afterEach, describe, expect, it, vi } from 'vitest';
import { cached, clearCache, peek, setBackgroundFetch, withDeadline } from '../src/lib/server/cache';
import { dailyMedians, lowestRecent, measureStake, MEASURED_SOURCE, rollingMedian } from '../src/lib/server/lst';
import type { SeriesPoint } from '../src/lib/math';

const H = 3_600_000;
const T0 = Date.UTC(2026, 10, 3, 0, 0, 0);

/** `days` of hourly prices: SOL wanders, the staking coin is SOL times a ratio growing at `apy`. */
function pair(apy: number, noise = 0.001, seed = 7, days = 30): { coin: SeriesPoint[]; sol: SeriesPoint[] } {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
  const coin: SeriesPoint[] = [], sol: SeriesPoint[] = [];
  let p = 140;
  for (let i = 0; i <= days * 24; i++) {
    const t = T0 + i * H;
    p *= 1 + rnd() * 0.01;
    const ratio = 1.25 * Math.pow(1 + apy / 100, (i * H) / (365 * 86_400_000));
    sol.push({ t, v: p });
    coin.push({ t, v: p * ratio * (1 + rnd() * noise) });
  }
  return { coin, sol };
}

describe('measureStake', () => {
  it('recovers a clean 6% staking rate and trusts it', () => {
    const { coin, sol } = pair(6, 0.0005);
    const m = measureStake(coin, sol);
    expect(m.growth!.apy).toBeCloseTo(6, 0);
    expect(m.growth!.r2).toBeGreaterThan(0.9);
    expect(m.trusted).toBe(true);
    expect(m.problem).toBeNull();
    expect(m.dipPct!).toBeLessThan(0.5);
  });

  it('rejects a rate outside 4% to 11%', () => {
    const { coin, sol } = pair(15, 0.0002);
    const m = measureStake(coin, sol);
    expect(m.trusted).toBe(false);
    expect(m.problem).toMatch(/outside the 4% to 11%/);
  });

  it('rejects a noisy fit with r2 under 0.9', () => {
    const { coin, sol } = pair(6, 0.05);
    const m = measureStake(coin, sol);
    expect(m.growth!.r2).toBeLessThan(0.9);
    expect(m.trusted).toBe(false);
    expect(m.problem).toMatch(/too noisy \(r2 0\.\d{3}, below the 0\.90 we need\)/);
  });

  it('gives no measurement with too few prices', () => {
    const { coin, sol } = pair(6);
    const m = measureStake(coin.slice(0, 5), sol.slice(0, 5));
    expect(m.growth).toBeNull();
    expect(m.trusted).toBe(false);
    expect(m.points).toBe(5);
    expect(m.problem).toMatch(/returned 5 usable hourly prices over 60 days/);
    expect(measureStake([], sol).points).toBe(0);
  });

  it('fits a 60 day series over all 60 days', () => {
    const { coin, sol } = pair(5, 0.0005, 7, 60);
    const m = measureStake(coin, sol);
    expect(m.growth!.days).toBeGreaterThan(58);
    expect(m.growth!.apy).toBeCloseTo(5, 0);
    expect(m.points).toBe(60 * 24 + 1);
    expect(m.trusted).toBe(true);
    expect(MEASURED_SOURCE).toBe('CoinGecko price history, 60 days');
  });

  it('does not trust a coin whose history stops 3 days before SOL\'s, and says why', () => {
    const { coin, sol } = pair(5, 0.0005, 7, 60);
    const m = measureStake(coin.slice(0, coin.length - 72), sol);
    expect(m.growth!.r2).toBeGreaterThan(0.9);
    expect(m.staleDays).toBe(3);
    expect(m.trusted).toBe(false);
    expect(m.problem).toBe("CoinGecko's price history for it stops 3 days ago");
  });

  it('trusts a coin whose history stops 40 hours before SOL\'s', () => {
    const { coin, sol } = pair(5, 0.0005, 7, 60);
    const m = measureStake(coin.slice(0, coin.length - 40), sol);
    expect(m.staleDays).toBeNull();
    expect(m.trusted).toBe(true);
  });

  it('reports the dip and the lowest price from the newest 30 days only', () => {
    const { coin, sol } = pair(5, 0.0002, 7, 60);
    // A 3% fall against SOL lasting a day, 45 days before the end of the chart.
    const end = coin.length - 1, at = end - 45 * 24;
    for (let i = at; i < at + 24; i++) coin[i] = { ...coin[i], v: coin[i].v * 0.97 };
    const m = measureStake(coin, sol);
    expect(m.dipPct!).toBeLessThan(0.5);
    expect(m.dipPoints).toBe(30 * 24 + 1);
    // The same fall in a chart that ends 15 days after it is reported.
    const cut = at + 15 * 24;
    expect(measureStake(coin.slice(0, cut), sol.slice(0, cut)).dipPct!).toBeGreaterThan(2);
    const usd = Array.from({ length: 60 * 24 + 1 }, (_, i) => ({ t: T0 + i * H, v: i === 15 * 24 ? 0.97 : 1 }));
    expect(lowestRecent(usd)).toBe(1);
    expect(lowestRecent(usd.slice(0, 40 * 24))).toBe(0.97);
    expect(lowestRecent([])).toBeNull();
  });

  it('ignores one odd hour when measuring the dip', () => {
    const { coin, sol } = pair(6, 0.0002);
    coin[300] = { ...coin[300], v: coin[300].v * 0.95 };
    expect(measureStake(coin, sol).dipPct!).toBeLessThan(0.5);
  });
});

describe('series helpers', () => {
  it('daily medians drop thin days', () => {
    const pts = Array.from({ length: 30 }, (_, i) => ({ t: T0 + i * H, v: i }));
    const d = dailyMedians(pts);
    expect(d).toHaveLength(1);
    expect(d[0].v).toBe(11.5);
  });
  it('rolling median removes a single spike', () => {
    const pts = [1, 1, 9, 1, 1].map((v, i) => ({ t: i, v }));
    expect(rollingMedian(pts, 1).map((p) => p.v)).toEqual([1, 1, 1, 1, 1]);
  });
});

describe('cache', () => {
  afterEach(() => { clearCache(); vi.useRealTimers(); });

  it('shares one fetch between callers', async () => {
    let calls = 0;
    const fn = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return calls; };
    const [a, b] = await Promise.all([cached('k', 1000, fn), cached('k', 1000, fn)]);
    expect(a).toBe(1);
    expect(b).toBe(1);
    expect(calls).toBe(1);
  });

  it('serves the old value when a refresh fails', async () => {
    await cached('k2', 1, async () => 'old');
    await new Promise((r) => setTimeout(r, 5));
    const v = await cached('k2', 1, async () => { throw new Error('down'); });
    expect(v).toBe('old');
  });

  it('peek answers at once and fetches in the background', async () => {
    expect(peek('k3', 1000, async () => 42)).toBeUndefined();
    await new Promise((r) => setTimeout(r, 5));
    expect(peek('k3', 1000, async () => 0)).toBe(42);
  });

  it('peek does not fetch when background fetching is off', async () => {
    setBackgroundFetch(false);
    let calls = 0;
    expect(peek('k4', 1000, async () => ++calls)).toBeUndefined();
    await new Promise((r) => setTimeout(r, 5));
    expect(calls).toBe(0);
    setBackgroundFetch(true);
  });

  it('withDeadline gives up without cancelling', async () => {
    const slow = new Promise<number>((r) => setTimeout(() => r(1), 50));
    expect((await withDeadline(slow, 5)).timedOut).toBe(true);
    expect((await withDeadline(Promise.resolve(2), 50)).value).toBe(2);
    expect((await withDeadline(Promise.reject(new Error('x')), 50)).error).toBe('x');
  });
});
