// Maths shared by the server and the interface. Pure functions, no network.
import type { BreakEven, Verdict } from './types';

export const MS_PER_DAY = 86_400_000;
export const MS_PER_YEAR = 365 * MS_PER_DAY;

/** Yearly simple rate in percent to yearly compounded rate in percent. Daily compounding by default. */
export function aprToApy(aprPct: number, periods = 365): number {
  return (Math.pow(1 + aprPct / 100 / periods, periods) - 1) * 100;
}

export interface SeriesPoint { t: number; v: number }   // t is milliseconds since 1970

/**
 * Pair two price series by time and divide them: a / b.
 * Used for a staking coin against SOL, where the ratio only grows as staking rewards arrive.
 * Points further apart than `tolMs` are dropped rather than guessed.
 */
export function ratioSeries(a: SeriesPoint[], b: SeriesPoint[], tolMs = 2 * 3_600_000): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  let j = 0;
  for (const p of a) {
    while (j + 1 < b.length && Math.abs(b[j + 1].t - p.t) <= Math.abs(b[j].t - p.t)) j++;
    const q = b[j];
    if (!q || Math.abs(q.t - p.t) > tolMs || !(q.v > 0) || !(p.v > 0)) continue;
    out.push({ t: p.t, v: p.v / q.v });
  }
  return out;
}

export interface Growth { apy: number; r2: number; days: number; n: number }

/**
 * Yearly growth of a series, fitted by least squares on ln(v) against time.
 * A fitted line uses every point, so one odd price at the start or the end cannot swing the answer.
 * Returns null when there are fewer than 8 usable points or no time span.
 */
export function annualisedGrowth(points: SeriesPoint[]): Growth | null {
  const pts = points.filter((p) => Number.isFinite(p.t) && p.v > 0).sort((p, q) => p.t - q.t);
  const n = pts.length;
  if (n < 8) return null;
  const t0 = pts[0].t;
  const xs = pts.map((p) => (p.t - t0) / MS_PER_YEAR);
  const ys = pts.map((p) => Math.log(p.v));
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;                      // ln units per year
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { apy: (Math.exp(slope) - 1) * 100, r2, days: (pts[n - 1].t - t0) / MS_PER_DAY, n };
}

/** The deepest fall below an earlier high, in percent. 0 when the series never fell. */
export function worstDip(points: SeriesPoint[]): number {
  let peak = -Infinity, worst = 0;
  for (const p of points) {
    if (!(p.v > 0)) continue;
    if (p.v > peak) peak = p.v;
    const dip = (1 - p.v / peak) * 100;
    if (dip > worst) worst = dip;
  }
  return worst;
}

/** The lowest value in a series, or null when it is empty. */
export function lowest(points: SeriesPoint[]): number | null {
  let lo: number | null = null;
  for (const p of points) if (p.v > 0 && (lo === null || p.v < lo)) lo = p.v;
  return lo;
}

export function usd(n: number): string {
  const a = Math.abs(n);
  const digits = a >= 100 ? 0 : a >= 0.1 || a === 0 ? 2 : 4;   // small costs keep their detail
  return (n < 0 ? '-$' : '$') + a.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function daysText(days: number): string {
  if (days < 1) return 'less than a day';
  if (days < 60) return `about ${Math.round(days)} ${Math.round(days) === 1 ? 'day' : 'days'}`;
  if (days < 730) return `about ${Math.round(days / 30)} months`;
  return `about ${Math.round(days / 365)} years`;
}

/**
 * How long a move takes to pay for itself.
 * costUsd: everything the move costs once (fees and swap loss). amountUsd: the value being moved.
 * apyGainPct: the new rate minus the old rate, in percentage points.
 */
export function breakEven(input: { costUsd: number | null; amountUsd: number | null; apyGainPct: number }): BreakEven {
  const { costUsd, amountUsd, apyGainPct } = input;
  if (costUsd === null || amountUsd === null || !Number.isFinite(apyGainPct)) {
    return { costUsd, gainPerDayUsd: null, days: null, verdict: 'unknown', text: 'The cost or the value could not be worked out, so there is no payback estimate.' };
  }
  const gainPerDayUsd = (amountUsd * apyGainPct) / 100 / 365;
  if (gainPerDayUsd <= 0) {
    return { costUsd, gainPerDayUsd, days: null, verdict: 'not-worth-it', text: `The move costs about ${usd(costUsd)} and the new rate is not higher, so it never pays for itself.` };
  }
  const days = costUsd / gainPerDayUsd;
  const verdict: Verdict = days <= 30 ? 'worth-it' : days <= 180 ? 'slow' : 'not-worth-it';
  const text = `The move costs about ${usd(costUsd)}. The better rate earns about ${usd(gainPerDayUsd)} more per day. It pays for itself in ${daysText(days)}, if rates stay as they are.`;
  return { costUsd, gainPerDayUsd, days, verdict, text };
}
