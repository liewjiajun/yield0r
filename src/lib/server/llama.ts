// DefiLlama yields: 30 day mean rates, 24 hour changes, and watch-only pools. Solana rows only.
// The full file is about 11 MB, so it is fetched at most once every 15 minutes and kept on disk.
import { cached } from './cache';
import { getJson } from './http';

export const LLAMA_URL = 'https://yields.llama.fi/pools';
export const LLAMA_TTL_MS = 15 * 60_000;
export const llamaPoolUrl = (pool: string) => `https://defillama.com/yields/pool/${pool}`;

export interface LlamaRow {
  pool: string;
  project: string;
  symbol: string;
  poolMeta: string | null;
  tvlUsd: number;
  apy: number | null;
  apyBase: number | null;
  apyReward: number | null;
  apyMean30d: number | null;
  apyPct1D: number | null;
  stablecoin: boolean;
  exposure: string;
  underlyingTokens: string[];
}

export interface LlamaData { rows: LlamaRow[]; at: string }

const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseLlama(body: { data?: Record<string, unknown>[] }, at: string): LlamaData {
  const rows: LlamaRow[] = [];
  for (const r of body.data ?? []) {
    if (r.chain !== 'Solana') continue;
    rows.push({
      pool: String(r.pool),
      project: String(r.project),
      symbol: String(r.symbol),
      poolMeta: typeof r.poolMeta === 'string' ? r.poolMeta : null,
      tvlUsd: n(r.tvlUsd) ?? 0,
      apy: n(r.apy),
      apyBase: n(r.apyBase),
      apyReward: n(r.apyReward),
      apyMean30d: n(r.apyMean30d),
      apyPct1D: n(r.apyPct1D),
      stablecoin: r.stablecoin === true,
      exposure: String(r.exposure),
      underlyingTokens: Array.isArray(r.underlyingTokens) ? r.underlyingTokens.map(String) : [],
    });
  }
  return { rows, at };
}

export function fetchLlama(): Promise<LlamaData> {
  return cached('llama:solana', LLAMA_TTL_MS, async () => {
    const body = await getJson<{ data?: Record<string, unknown>[] }>(LLAMA_URL, { timeoutMs: 30_000 });
    return parseLlama(body, new Date().toISOString());
  }, { persist: true, staleWhileRefresh: true });
}

/** The DefiLlama row for a Jupiter Lend Earn vault. */
export function llamaJupiter(rows: LlamaRow[], assetMint: string): LlamaRow | undefined {
  return rows.find((r) => r.project === 'jupiter-lend' && r.poolMeta === 'Earn' && r.underlyingTokens[0] === assetMint);
}

/**
 * The DefiLlama row for a Kamino reserve: same market name and coin, closest in rate.
 * (DefiLlama's tvlUsd for Kamino is supply minus borrows, so size does not match; the rate does.)
 */
export function llamaKamino(rows: LlamaRow[], marketName: string | null, mint: string, apy: number): LlamaRow | undefined {
  if (!marketName) return undefined;
  const hits = rows.filter((r) => r.project === 'kamino-lend' && r.poolMeta === marketName && r.underlyingTokens[0] === mint);
  return hits.sort((a, b) => Math.abs((a.apyBase ?? a.apy ?? 0) - apy) - Math.abs((b.apyBase ?? b.apy ?? 0) - apy))[0];
}

const LENDING = new Set(['jupiter-lend', 'kamino-lend', 'save', 'project-0', 'loopscale-lending', 'marginfi-lending', 'drift-protocol']);

/** The DefiLlama staking row for a staking coin: SOL underneath, same symbol, not a lending market. */
export function llamaStaking(rows: LlamaRow[], symbol: string, wsol: string): LlamaRow | undefined {
  const s = symbol.toUpperCase();
  return rows.find((r) => !LENDING.has(r.project) && r.symbol.toUpperCase() === s && r.underlyingTokens.length === 1 && r.underlyingTokens[0] === wsol);
}

export const MIN_WATCH_TVL = 10_000_000;
export const MAX_WATCH = 15;

/**
 * Watch-only pools: single coin Solana pools of at least $10M with a rate above 0, for a coin in our
 * registry, that the board does not already list. Largest first, at most 15.
 */
/** Two DefiLlama rows that are one pool under two names: same coin, rate within 0.01 points, size within 1%. */
export function sameMarket(a: LlamaRow, b: LlamaRow): boolean {
  return a.underlyingTokens[0] === b.underlyingTokens[0]
    && Math.abs((a.apy ?? 0) - (b.apy ?? 0)) <= 0.01
    && Math.abs(a.tvlUsd - b.tvlUsd) <= 0.01 * Math.max(a.tvlUsd, b.tvlUsd);
}

export function watchRows(rows: LlamaRow[], isTracked: (mint: string) => boolean, alreadyListed: Set<string>): LlamaRow[] {
  return rows
    .filter((r) => r.exposure === 'single' && r.tvlUsd >= MIN_WATCH_TVL && (r.apy ?? 0) > 0)
    .filter((r) => r.underlyingTokens.length === 1 && isTracked(r.underlyingTokens[0]) && !alreadyListed.has(r.pool))
    .sort((a, b) => b.tvlUsd - a.tvlUsd)
    .reduce<LlamaRow[]>((kept, r) => (kept.some((k) => sameMarket(k, r)) ? kept : [...kept, r]), [])
    .slice(0, MAX_WATCH);
}

/** "kamino-lend" becomes "Kamino Lend". */
export function projectName(slug: string): string {
  return slug.split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}

export const LLAMA_ATTRIBUTION = { label: 'Yield data by DefiLlama', url: 'https://defillama.com/yields' };
