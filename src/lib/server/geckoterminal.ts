// GeckoTerminal: CoinGecko's on-chain data. Token prices by mint, token facts, and trading pools.
// Without a key the public API at api.geckoterminal.com is used (about 30 calls a minute).
// With COINGECKO_API_KEY the same paths go to the CoinGecko API under /onchain (see coingecko.ts).
import { peek } from './cache';
import { cgConfig, ensurePlan } from './coingecko';
import { getJson, makeLimiter, type Priority } from './http';

const PUBLIC_BASE = 'https://api.geckoterminal.com/api/v2';

export function gtBase(): { base: string; headers: Record<string, string>; spacingMs: number } {
  const cg = cgConfig();
  if (cg.plan === 'none') return { base: PUBLIC_BASE, headers: {}, spacingMs: 2100 };
  return { base: `${cg.base}/onchain`, headers: cg.headers, spacingMs: cg.spacingMs };
}

const schedule = makeLimiter(() => gtBase().spacingMs);

export async function gtGet<T>(path: string, priority: Priority = 'high'): Promise<T> {
  await ensurePlan();
  return schedule(() => {
    const cfg = gtBase();
    return getJson<T>(`${cfg.base}${path}`, { timeoutMs: 12_000, headers: cfg.headers, retries: 1, retryWaitMs: 5000 });
  }, priority);
}

interface TokenPriceBody { data?: { attributes?: { token_prices?: Record<string, string | null> } } }

/** USD price per mint. Mints with no price are missing from the result. */
export async function gtTokenPrices(mints: string[]): Promise<Record<string, number>> {
  const uniq = [...new Set(mints)];
  const out: Record<string, number> = {};
  for (let i = 0; i < uniq.length; i += 30) {
    const part = uniq.slice(i, i + 30);
    const body = await gtGet<TokenPriceBody>(`/simple/networks/solana/token_price/${part.join(',')}`);
    for (const [mint, raw] of Object.entries(body.data?.attributes?.token_prices ?? {})) {
      const usd = Number(raw);
      if (raw && Number.isFinite(usd) && usd > 0) out[mint] = usd;
    }
  }
  return out;
}

export interface TokenFacts {
  mint: string;
  freezeAuthority: boolean | null;   // null when GeckoTerminal does not say
  mintAuthority: boolean | null;
  holders: number | null;
  top10Pct: number | null;
  coingeckoId: string | null;
}

interface TokenInfoBody {
  data?: { attributes?: {
    address?: string;
    freeze_authority?: string | null;
    mint_authority?: string | null;
    coingecko_coin_id?: string | null;
    holders?: { count?: number | null; distribution_percentage?: { top_10?: string | null } | null } | null;
  } };
}

function yesNo(v: string | null | undefined): boolean | null {
  if (v === 'yes') return true;
  if (v === 'no') return false;
  return null;
}

export function parseTokenInfo(mint: string, body: TokenInfoBody): TokenFacts {
  const a = body.data?.attributes ?? {};
  const top = Number(a.holders?.distribution_percentage?.top_10);
  const count = a.holders?.count;
  return {
    mint,
    freezeAuthority: yesNo(a.freeze_authority),
    mintAuthority: yesNo(a.mint_authority),
    holders: typeof count === 'number' && Number.isFinite(count) ? count : null,
    top10Pct: Number.isFinite(top) ? top : null,
    coingeckoId: a.coingecko_coin_id ?? null,
  };
}

export async function gtTokenInfo(mint: string, priority: Priority = 'low'): Promise<TokenFacts & { website: string | null }> {
  const body = await gtGet<TokenInfoBody & { data?: { attributes?: { websites?: string[] } } }>(`/networks/solana/tokens/${mint}/info`, priority);
  const site = body.data?.attributes?.websites?.find((w) => /^https:\/\//.test(w)) ?? null;
  return { ...parseTokenInfo(mint, body), website: site };
}

export interface PoolRow {
  address: string;
  name: string;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  createdAt: string | null;
  baseMint: string | null;
  quoteMint: string | null;
}

interface PoolsBody {
  data?: {
    attributes?: { address?: string; name?: string; reserve_in_usd?: string | null; pool_created_at?: string | null; volume_usd?: { h24?: string | null } };
    relationships?: { base_token?: { data?: { id?: string } }; quote_token?: { data?: { id?: string } } };
  }[];
}

const num = (s: string | null | undefined): number | null => {
  const n = Number(s);
  return s !== null && s !== undefined && s !== '' && Number.isFinite(n) ? n : null;
};
const mintOf = (id: string | undefined): string | null => (id && id.startsWith('solana_') ? id.slice(7) : null);

export function parsePools(body: PoolsBody): PoolRow[] {
  return (body.data ?? []).map((p) => ({
    address: p.attributes?.address ?? '',
    name: p.attributes?.name ?? '',
    reserveUsd: num(p.attributes?.reserve_in_usd),
    volume24hUsd: num(p.attributes?.volume_usd?.h24),
    createdAt: p.attributes?.pool_created_at ?? null,
    baseMint: mintOf(p.relationships?.base_token?.data?.id),
    quoteMint: mintOf(p.relationships?.quote_token?.data?.id),
  }));
}

/**
 * A coin's first page of pools: 20 rows in GeckoTerminal's default order, `h24_volume_usd_liquidity_desc`
 * (from its swagger at api.geckoterminal.com/docs/v2/swagger.json). Not every pool, so the USD counted
 * from it is a lower bound.
 */
export async function gtTokenPools(mint: string, priority: Priority = 'low'): Promise<PoolRow[]> {
  return parsePools(await gtGet<PoolsBody>(`/networks/solana/tokens/${mint}/pools`, priority));
}

export const GT_FACTS_TTL_MS = 6 * 3_600_000;

/** Token facts if stored (fresh or stale); starts a background fetch when due. Kept on disk. */
export function peekTokenInfo(mint: string): (TokenFacts & { website: string | null }) | undefined {
  return peek(`gt:info:${mint}`, GT_FACTS_TTL_MS, () => gtTokenInfo(mint, 'low'), { persist: true });
}

/** A coin's top pools if stored (fresh or stale); starts a background fetch when due. Kept on disk. */
export function peekTokenPools(mint: string): PoolRow[] | undefined {
  return peek(`gt:pools:${mint}`, GT_FACTS_TTL_MS, () => gtTokenPools(mint, 'low'), { persist: true });
}

export const GT_ATTRIBUTION = { label: 'On-chain data powered by GeckoTerminal', url: 'https://www.geckoterminal.com' };
