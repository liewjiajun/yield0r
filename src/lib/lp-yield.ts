// The fee yield of a pool. Shared by the pool rows, the wallet's pool shares and the move dialog.
import type { LpPool } from './lp-types';

const finite = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);

type FeeInputs = Pick<LpPool, 'fee7dUsd' | 'fee24hUsd' | 'tvlUsd'>;

/** A fee total over `days` as a yearly percent of the pool's size. Null without a real fee and a size above zero. */
function yearly(fee: number | null | undefined, tvl: number | null | undefined, days: number): number | null {
  if (!finite(tvl) || tvl <= 0 || !finite(fee) || fee < 0) return null;
  return (fee / tvl) * (365 / days) * 100;
}

/**
 * All trading fees over the pool's size, as a yearly percent, and which window it came from: the last 24 hours,
 * which is what Raydium, Orca and Meteora each show as a pool's headline rate, else 7 days when the exchange gives
 * no 24 hour figure. Null when it cannot be worked out. It is the whole pool's gross fees, not what one depositor is paid.
 */
export function lpFeeYield(p: FeeInputs): { pct: number; window: '24h' | '7d' } | null {
  const day = yearly(p.fee24hUsd, p.tvlUsd, 1);
  if (day !== null) return { pct: day, window: '24h' };
  const week = yearly(p.fee7dUsd, p.tvlUsd, 7);
  if (week !== null) return { pct: week, window: '7d' };
  return null;
}

/** The last 7 days of fees as a yearly percent of the pool's size, for Details. Null when not known. */
export function lpFeeYield7d(p: FeeInputs): number | null {
  return yearly(p.fee7dUsd, p.tvlUsd, 7);
}
