// Pool data. A pool is compare only unless it carries `move`. Pools are never wallet suggestions.
export interface LpComparison {
  startAt: string;
  endAt: string;
  priceEffectPct: number;
  source: string;
}
export interface LpPool {
  address: string;
  dex: string;
  tokenA: { mint: string; symbol: string };
  tokenB: { mint: string; symbol: string };
  kind: 'full' | 'concentrated' | 'other';
  tvlUsd: number | null;
  volume24hUsd: number | null;
  fee24hUsd: number | null;
  /** Gross trading fees over 7 days, from the exchange's own API. Missing when not reported or not checkable. */
  fee7dUsd?: number | null;
  rewardAprPct: number | null;
  poolFeePct: number | null;
  source: string;
  sourceUrl: string;
  at: string;
  createdAt?: string | null;
  priceChange24hPct?: number | null;
  buys24h?: number | null;
  sells24h?: number | null;
  buyers24h?: number | null;
  sellers24h?: number | null;
  volume1hUsd?: number | null;
  tokenAPriceUsd?: number | null;
  tokenBPriceUsd?: number | null;
  feeSource?: string;
  feeAt?: string;
  feeSourceUrl?: string;
  comparison: LpComparison | null;
  /**
   * Set only when yield0r can build moves into and out of this pool: the pool's LP coin.
   * Every other pool stays compare only.
   */
  move?: { lpMint: string; lpDecimals: number };
}
export interface LpResponse {
  at: string;
  pools: LpPool[];
  warnings: string[];
}
