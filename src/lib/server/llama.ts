// DefiLlama yields: 30 day mean rates, 24 hour changes, and watch-only pools. Solana rows only.
// The full file is about 11 MB, so it is fetched at most once every 15 minutes and kept on disk.
import { cached } from './cache';
import { getJson } from './http';

export const LLAMA_URL = 'https://yields.llama.fi/pools';
export const LLAMA_TTL_MS = 15 * 60_000;
export const llamaPoolUrl = (pool: string) => `https://defillama.com/yields/pool/${pool}`;

/**
 * The protocol's own app for a DefiLlama project, by slug. A watch row links here so the user can deposit
 * there. Each answered 200 on 10 Dec 2026. Never DefiLlama's own `url` field: Jupiter's carries a
 * referral code. A slug not listed keeps the DefiLlama pool page.
 */
export const LLAMA_APP_URLS: Record<string, string> = {
  'kamino-lend': 'https://kamino.com/',
  'jupiter-lend': 'https://jup.ag/lend/earn',
  'onre': 'https://app.onre.finance',
  'stkesol-by-sol-strategies': 'https://app.solstrategies.io',
  'jagpool-staked-sol': 'https://www.jagpool.xyz/',
};

/** Where a watch row links: the protocol's app when listed above, else the DefiLlama pool page. */
export function llamaAppUrl(r: Pick<LlamaRow, 'project' | 'pool'>): string {
  return Object.hasOwn(LLAMA_APP_URLS, r.project) ? LLAMA_APP_URLS[r.project] : llamaPoolUrl(r.pool);
}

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

/**
 * DefiLlama's project for each staking coin, by our symbol. A row is used only when both its project
 * and its symbol match, never by symbol alone. Observed 10 Dec 2026: every one of these rows has
 * wrapped SOL alone underneath. DefiLlama had no row for gtSOL, MXSOL, stSOL or BGSOL that day.
 */
export const LLAMA_STAKING_PROJECTS: Record<string, string> = {
  BNSOL: 'binance-staked-sol',
  bSOL: 'blazestake',
  dfdvSOL: 'dfdv-staked-sol',
  dSOL: 'drift-staked-sol',
  hSOL: 'helius-staked-sol',
  INF: 'sanctum-infinity',
  JitoSOL: 'jito-liquid-staking',
  JupSOL: 'jupiter-staked-sol',
  mSOL: 'marinade-liquid-staking',
  vSOL: 'the-vault-liquid-staking',
  PSOL: 'phantom-sol',
  JSOL: 'jpool',
  bbSOL: 'bybit-staked-sol',
  hyloSOL: 'hylo-lsts',
  bonkSOL: 'bonk-staked-sol',
};

/** The DefiLlama staking row for a staking coin: its own project, same symbol, SOL alone underneath. */
export function llamaStaking(rows: LlamaRow[], symbol: string, wsol: string): LlamaRow | undefined {
  const project = LLAMA_STAKING_PROJECTS[symbol];
  if (!project) return undefined;
  const s = symbol.toUpperCase();
  return rows.find((r) => r.project === project && r.symbol.toUpperCase() === s && r.underlyingTokens.length === 1 && r.underlyingTokens[0] === wsol);
}

/** A staking row's 30 day average is shown only from a pool of at least $1M. */
export const MIN_STAKING_TVL = 1_000_000;
export const LLAMA_STAKING_SOURCE = 'DefiLlama, 30 day average';

/**
 * The staking rate to show from a DefiLlama row when CoinGecko cannot give one: the 30 day average
 * (`apy` jumps from epoch to epoch). Null unless it is a finite number inside the same band our own
 * measurement must meet, and the row holds at least $1M. Null is never shown as 0.
 */
export function llamaStakingRate(r: LlamaRow | undefined, minApy: number, maxApy: number): number | null {
  if (!r || r.tvlUsd < MIN_STAKING_TVL) return null;
  const m = r.apyMean30d;
  return typeof m === 'number' && Number.isFinite(m) && m >= minApy && m <= maxApy ? m : null;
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
