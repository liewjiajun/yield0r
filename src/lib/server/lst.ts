// Staking yield measured from CoinGecko price history, not taken from anyone's advert.
// A staking coin is worth a growing amount of SOL as rewards arrive, so the ratio coin/SOL rises.
// We fetch 60 days of hourly USD prices for the coin and for SOL, divide them hour by hour,
// take each day's middle (median) ratio, and fit the yearly growth of those daily values.
// Why 60 days: on 10 Dec 2026 the 60 day fit was within 0.12 points of what Jito, Marinade and SolBlaze
// report themselves, and the 30 day fit was 0.4 to 0.9 points low (table in docs/SPEC.md).
// A longer window needs a freshness rule: dSOL's history stopped 51 days before and still fitted well.
// Why daily medians: the two hourly prices are sampled at slightly different moments, which adds
// noise while SOL moves; on 3 Dec 2026 the raw hourly fit for JitoSOL had r2 0.47 and the daily
// one 0.95, with almost the same rate (5.00% against 4.83%).
// SOL is `wrapped-solana` (the registry id). It gave the cleaner series of the two ids on 3 Dec 2026:
// mean r2 across five staking coins 0.90 daily and 0.53 hourly, against 0.88 and 0.44 for `solana`.
import { annualisedGrowth, lowest, ratioSeries, worstDip, type Growth, type SeriesPoint } from '../math';
import { cached, cacheMeta, peek } from './cache';
import { cgMarketChart, type Chart } from './coingecko';
import type { Priority } from './http';

export const SOL_CG_ID = 'wrapped-solana';
export const CHART_TTL_MS = 6 * 3_600_000;
export const MEASURED_SOURCE = 'CoinGecko price history, 60 days';
export const CHART_DAYS = 60;
/** The dip against SOL and a stablecoin's lowest price use only this newest part of the chart. */
export const RECENT_MS = 30 * 86_400_000;
/** A coin's newest price may be at most this much older than SOL's newest, or its rate is not trusted. */
export const MAX_LAG_MS = 48 * 3_600_000;
export const MIN_SANE_APY = 4;
export const MAX_SANE_APY = 11;
export const MIN_R2 = 0.9;

const chartKey = (id: string) => `cg:chart60:${id}`;

/** r2 cut down (never rounded up) to 3 places, so 0.8996 reads 0.899 and not a passing 0.900. */
export const r2Floor = (r2: number) => Math.floor(r2 * 1000) / 1000;

/** 60 days of hourly prices for a CoinGecko id, cached 6 hours and kept on disk. */
export function getChart(id: string, priority: Priority = 'low'): Promise<Chart> {
  return cached(chartKey(id), CHART_TTL_MS, () => cgMarketChart(id, CHART_DAYS, priority), { persist: true });
}

/** The chart now if one is stored (it may be stale). Starts a background fetch when due. */
export function peekChart(id: string): Chart | undefined {
  return peek(chartKey(id), CHART_TTL_MS, () => cgMarketChart(id, CHART_DAYS, 'low'), { persist: true });
}

function median(vs: number[]): number {
  const s = [...vs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** One point per UTC day: the median of that day's values. Days with under 12 points are dropped. */
export function dailyMedians(points: SeriesPoint[], minPerDay = 12): SeriesPoint[] {
  const byDay = new Map<number, number[]>();
  for (const p of points) {
    const d = Math.floor(p.t / 86_400_000);
    const list = byDay.get(d);
    if (list) list.push(p.v);
    else byDay.set(d, [p.v]);
  }
  return [...byDay.entries()]
    .filter(([, vs]) => vs.length >= minPerDay)
    .sort((a, b) => a[0] - b[0])
    .map(([d, vs]) => ({ t: d * 86_400_000 + 43_200_000, v: median(vs) }));
}

/** Each point replaced by the median of itself and its neighbours, so a single odd hour is ignored. */
export function rollingMedian(points: SeriesPoint[], half = 1): SeriesPoint[] {
  return points.map((p, i) => ({ t: p.t, v: median(points.slice(Math.max(0, i - half), i + half + 1).map((q) => q.v)) }));
}

/** The points no more than 30 days older than `endT` (by default the series' own newest point). */
export function recent(points: SeriesPoint[], endT?: number): SeriesPoint[] {
  const end = endT ?? (points.length ? points[points.length - 1].t : 0);
  return points.filter((p) => p.t >= end - RECENT_MS && p.t <= end);
}

/** Lowest price over the newest 30 days of a chart, or null when there are none. */
export const lowestRecent = (prices: SeriesPoint[]) => lowest(recent(prices));

export interface StakeMeasure {
  growth: Growth | null;          // fit on daily medians
  hourlyR2: number | null;        // the same fit on raw hourly ratios, for the record
  dipPct: number | null;          // deepest fall against SOL over the newest 30 days, single odd hours ignored
  dipPoints: number;              // hourly coin/SOL ratios in those 30 days
  staleDays: number | null;       // days the coin's newest price lags SOL's, when over 48 hours
  trusted: boolean;               // rate in the sane range, r2 at least 0.9, history current
  problem: string | null;         // why it is not trusted, in plain words
  points: number;                 // hourly coin/SOL ratios that went into the fit (60 days)
}

export function measureStake(coin: SeriesPoint[], sol: SeriesPoint[]): StakeMeasure {
  const ratio = ratioSeries(coin, sol);
  const growth = annualisedGrowth(dailyMedians(ratio));
  const hourly = annualisedGrowth(ratio);
  const solEnd = sol.length ? sol[sol.length - 1].t : undefined;
  const near = recent(ratio, solEnd);
  const dipPct = near.length >= 8 ? worstDip(rollingMedian(near, 1)) : null;
  const lagMs = coin.length && solEnd !== undefined ? solEnd - coin[coin.length - 1].t : 0;
  const staleDays = lagMs > MAX_LAG_MS ? Math.round(lagMs / 86_400_000) : null;
  let problem: string | null = null;
  if (staleDays !== null) problem = `CoinGecko's price history for it stops ${staleDays} days ago`;
  else if (!growth) problem = `CoinGecko returned ${ratio.length} usable hourly prices over ${CHART_DAYS} days, too few to fit a rate`;
  else if (growth.r2 < MIN_R2) problem = `the fit was too noisy (r2 ${r2Floor(growth.r2).toFixed(3)}, below the ${MIN_R2.toFixed(2)} we need)`;
  else if (growth.apy < MIN_SANE_APY || growth.apy > MAX_SANE_APY) {
    problem = `the measurement looks too noisy to trust: ${growth.apy.toFixed(2)}% is outside the ${MIN_SANE_APY}% to ${MAX_SANE_APY}% a staking coin earns today`;
  }
  return {
    growth, hourlyR2: hourly ? hourly.r2 : null, dipPct, dipPoints: near.length, staleDays,
    trusted: problem === null, problem, points: ratio.length,
  };
}

export interface StakeResult extends StakeMeasure {
  coingeckoId: string;
  marketCapUsd: number | null;
  at: string;                     // when the newer of the two charts was fetched
}

/** When a stored chart was fetched, as an ISO time, or null. */
export function chartAt(id: string): string | null {
  const at = cacheMeta(chartKey(id)).at;
  return at === null ? null : new Date(at).toISOString();
}

/**
 * The measurement for a staking coin if both charts are already stored, otherwise undefined
 * (and the charts are fetched in the background for a later call).
 */
export function peekStake(coingeckoId: string): StakeResult | undefined {
  const sol = peekChart(SOL_CG_ID);
  const coin = peekChart(coingeckoId);
  if (!sol || !coin) return undefined;
  const times = [chartAt(coingeckoId), chartAt(SOL_CG_ID)].filter((x): x is string => x !== null).sort();
  const at = times.length ? times[times.length - 1] : new Date().toISOString();
  return { ...measureStake(coin.prices, sol.prices), coingeckoId, marketCapUsd: coin.marketCapUsd, at };
}

/** Both charts fetched (waiting for them), then measured. Used by tests and warm-up. */
export async function measureStakeNow(coingeckoId: string, priority: Priority = 'low'): Promise<StakeResult> {
  const sol = await getChart(SOL_CG_ID, priority);
  const coin = await getChart(coingeckoId, priority);
  const times = [chartAt(coingeckoId), chartAt(SOL_CG_ID)].filter((x): x is string => x !== null).sort();
  const at = times.length ? times[times.length - 1] : new Date().toISOString();
  return { ...measureStake(coin.prices, sol.prices), coingeckoId, marketCapUsd: coin.marketCapUsd, at };
}

/** Lowest USD price in the newest 30 days of the chart, for a stablecoin, if its chart is stored. */
export function peekLowest(coingeckoId: string): number | null | undefined {
  const c = peekChart(coingeckoId);
  if (!c) return undefined;
  return lowestRecent(c.prices);
}
