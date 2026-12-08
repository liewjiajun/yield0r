// The fee yield of a pool. Shared by the pool rows, the wallet's pool shares and the move dialog.
import type { LpPool } from './lp-types';

const finite = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);

/**
 * All trading fees over the pool's size, as a yearly percent, and which window it came from: 7 days when the
 * exchange reports them, else 24 hours. Null when it cannot be worked out. It is the whole pool's gross fees,
 * not what one depositor is paid.
 */
export function lpFeeYield(p: Pick<LpPool, 'fee7dUsd' | 'fee24hUsd' | 'tvlUsd'>): { pct: number; window: '7d' | '24h' } | null {
  if (!finite(p.tvlUsd) || p.tvlUsd <= 0) return null;
  if (finite(p.fee7dUsd) && p.fee7dUsd >= 0) return { pct: (p.fee7dUsd / p.tvlUsd) * (365 / 7) * 100, window: '7d' };
  if (finite(p.fee24hUsd) && p.fee24hUsd >= 0) return { pct: (p.fee24hUsd / p.tvlUsd) * 365 * 100, window: '24h' };
  return null;
}
