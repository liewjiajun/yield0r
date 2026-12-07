import type { LpComparison, LpPool } from '../lp-types';
import type { SeriesPoint } from '../math';
import { ratioSeries } from '../math';
import registry from '../registry.json';
import { getChart } from './lst';

const HOUR = 3_600_000;
const WINDOW = 30 * 24 * HOUR;
const ids = new Map(registry.tokens.map(t => [t.mint, t.coingeckoId]));
const usable = (p: SeriesPoint) => Number.isFinite(p.t) && Number.isFinite(p.v) && p.v > 0;

// Equal starting values of each coin, constant product, no fees or rewards.
// This compares the pool with retaining the same quantities, not with keeping dollars.
export function modelFullRange(a: SeriesPoint[], b: SeriesPoint[], now: number): LpComparison | null {
  const sorted = (xs: SeriesPoint[]) => xs.filter(p => usable(p) && p.t <= now).sort((p,q) => p.t - q.t);
  const ratios = ratioSeries(sorted(a), sorted(b), HOUR / 3).filter(usable);
  const end = ratios.at(-1);
  if (!end || now - end.t > 8 * HOUR) return null;
  const target = end.t - WINDOW;
  const start = ratios.reduce((best,p) => Math.abs(p.t-target) < Math.abs(best.t-target) ? p : best);
  if (Math.abs(start.t-target) > 3 * HOUR) return null;
  const relative = end.v / start.v;
  if (!Number.isFinite(relative) || relative <= 0) return null;
  // Log form is symmetric in the two assets and stable for small price changes.
  const x = Math.log(relative) / 4;
  const diff = -200 * (Math.sinh(x) ** 2 / Math.cosh(2 * x));
  if (!Number.isFinite(diff)) return null;
  return { startAt: new Date(start.t).toISOString(), endAt: new Date(end.t).toISOString(),
    priceEffectPct: diff || 0, source: 'yield0r model using CoinGecko USD price history' };
}

export async function getLpComparison(pool: LpPool): Promise<LpComparison | null> {
  if (pool.kind !== 'full' || pool.tokenA.mint === pool.tokenB.mint) return null;
  const idA = ids.get(pool.tokenA.mint), idB = ids.get(pool.tokenB.mint);
  if (!idA || !idB || idA === idB) return null;
  try {
    const [a,b] = await Promise.all([getChart(idA), getChart(idB)]);
    const model = modelFullRange(a.prices, b.prices, Date.now());
    const created = Date.parse(pool.createdAt ?? '');
    return model && Number.isFinite(created) && created <= Date.parse(model.startAt) ? model : null;
  } catch { return null; }
}
