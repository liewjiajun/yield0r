import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { annualisedGrowth, aprToApy, breakEven, lowest, MS_PER_DAY, ratioSeries, usd, worstDip, type SeriesPoint } from '../src/lib/math';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const series = (name: string): SeriesPoint[] => fixture(name).prices.map(([t, v]: [number, number]) => ({ t, v }));

describe('aprToApy', () => {
  it('turns the Jupiter Lend USDC rate of 3.89% into the 3.9664% that DefiLlama showed at the same minute', () => {
    expect(aprToApy(3.89)).toBeCloseTo(3.9664, 3);
  });
  it('leaves zero at zero', () => {
    expect(aprToApy(0)).toBe(0);
  });
});

describe('annualisedGrowth', () => {
  it('recovers an exact 7% yearly growth from hourly points', () => {
    const k = Math.log(1.07) / (365 * MS_PER_DAY);
    const pts = Array.from({ length: 721 }, (_, i) => ({ t: 1_700_000_000_000 + i * 3_600_000, v: 1.3 * Math.exp(k * i * 3_600_000) }));
    const g = annualisedGrowth(pts)!;
    expect(g.apy).toBeCloseTo(7, 6);
    expect(g.r2).toBeCloseTo(1, 9);
    expect(g.days).toBeCloseTo(30, 6);
  });
  it('is not thrown by one bad price at the end', () => {
    const k = Math.log(1.07) / (365 * MS_PER_DAY);
    const pts = Array.from({ length: 721 }, (_, i) => ({ t: i * 3_600_000, v: Math.exp(k * i * 3_600_000) }));
    pts[720] = { ...pts[720], v: pts[720].v * 0.995 };          // a half percent dip on the last hour
    const endpoints = (Math.pow(pts[720].v / pts[0].v, 365 / 30) - 1) * 100;
    expect(endpoints).toBeLessThan(1.5);                         // the two-point method collapses
    expect(annualisedGrowth(pts)!.apy).toBeGreaterThan(6.5);     // the fitted line holds
  });
  it('returns null for too few points', () => {
    expect(annualisedGrowth([{ t: 0, v: 1 }, { t: 1, v: 1.1 }])).toBeNull();
  });
  it('measures JitoSOL against SOL from saved CoinGecko history in a believable range', () => {
    const ratio = ratioSeries(series('cg-chart-jitosol-30d-daily.json'), series('cg-chart-sol-30d-daily.json'));
    expect(ratio.length).toBeGreaterThanOrEqual(28);
    const g = annualisedGrowth(ratio)!;
    expect(g.apy).toBeGreaterThan(4);
    expect(g.apy).toBeLessThan(11);
  });
});

describe('ratioSeries', () => {
  it('pairs by nearest time and drops points with no partner', () => {
    const a = [{ t: 0, v: 10 }, { t: 3_600_000, v: 12 }, { t: 40 * 3_600_000, v: 99 }];
    const b = [{ t: 60_000, v: 5 }, { t: 3_660_000, v: 6 }];
    expect(ratioSeries(a, b)).toEqual([{ t: 0, v: 2 }, { t: 3_600_000, v: 2 }]);
  });
});

describe('worstDip and lowest', () => {
  it('finds the deepest fall below an earlier high', () => {
    const pts = [1, 1.01, 1.0, 1.02, 0.9996, 1.03].map((v, i) => ({ t: i, v }));
    expect(worstDip(pts)).toBeCloseTo((1 - 0.9996 / 1.02) * 100, 9);
    expect(lowest(pts)).toBe(0.9996);
  });
  it('is zero for a series that only rises', () => {
    expect(worstDip([1, 2, 3].map((v, i) => ({ t: i, v })))).toBe(0);
  });
});

describe('breakEven', () => {
  it('says a cheap move with a real gain is worth it', () => {
    const b = breakEven({ costUsd: 0.4, amountUsd: 10_000, apyGainPct: 2 });
    expect(b.gainPerDayUsd).toBeCloseTo(0.5479, 3);
    expect(b.days).toBeCloseTo(0.73, 2);
    expect(b.verdict).toBe('worth-it');
    expect(b.text).toContain('less than a day');
  });
  it('says a costly move on a small gain is not worth it', () => {
    const b = breakEven({ costUsd: 12, amountUsd: 500, apyGainPct: 0.5 });
    expect(b.days).toBeGreaterThan(180);
    expect(b.verdict).toBe('not-worth-it');
  });
  it('never pays back when the rate is not higher', () => {
    expect(breakEven({ costUsd: 1, amountUsd: 1000, apyGainPct: 0 }).verdict).toBe('not-worth-it');
    expect(breakEven({ costUsd: 1, amountUsd: 1000, apyGainPct: -1 }).days).toBeNull();
  });
  it('admits when it cannot know', () => {
    expect(breakEven({ costUsd: null, amountUsd: 1000, apyGainPct: 1 }).verdict).toBe('unknown');
  });
  it('writes no dashes into its sentences', () => {
    const texts = [breakEven({ costUsd: 0.4, amountUsd: 10_000, apyGainPct: 2 }), breakEven({ costUsd: 1, amountUsd: 1000, apyGainPct: 0 })].map((b) => b.text).join(' ');
    expect(texts).not.toMatch(/[\u2013\u2014]/);
  });
});

describe('usd', () => {
  it('keeps detail on small amounts and drops it on large ones', () => {
    expect(usd(0.0042)).toBe('$0.0042');
    expect(usd(12.5)).toBe('$12.50');
    expect(usd(1234.56)).toBe('$1,235');
    expect(usd(-3)).toBe('-$3.00');
  });
});
