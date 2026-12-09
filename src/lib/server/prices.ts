// Contract: the exported signature of getPricesUsd is fixed. The data lane owns the inside.
// CoinGecko `simple/price` is the first source (ids from the registry). Jupiter's price API fills the gaps,
// then GeckoTerminal fills what is still missing. Jupiter comes before GeckoTerminal because on 10 Dec 2026
// GeckoTerminal priced dSOL at $68.05 while Jupiter said $76.22 and a real swap gave $76.0.
// Registry lookups live here too, because pricing is their first user.
import registry from '../registry.json';
import type { Family, TokenInfo } from '../types';
import { cgSimplePrices } from './coingecko';
import { gtTokenPrices } from './geckoterminal';
import { jupPrices } from './jupiterPrice';

export interface PriceUsd {
  usd: number;
  source: 'CoinGecko' | 'Jupiter' | 'GeckoTerminal';
  at: string;                    // ISO time fetched
}

export interface RegToken {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  seenIn: string[];
  coingeckoId: string | null;
  family: Family;
  isLst: boolean;
}

export const REGISTRY = registry as { wsol: string; kaminoMainMarket: string; tokens: RegToken[] };
export const WSOL = REGISTRY.wsol;
const byMint = new Map(REGISTRY.tokens.map((t) => [t.mint, t]));

export function regToken(mint: string): RegToken | undefined {
  return byMint.get(mint);
}

export function tokenInfo(t: RegToken, icon?: string): TokenInfo {
  const out: TokenInfo = { mint: t.mint, symbol: t.symbol, name: t.name, decimals: t.decimals, family: t.family, coingeckoId: t.coingeckoId };
  if (icon) out.icon = icon;
  return out;
}

/** The CoinGecko id used for a coin's price: the registry's own id. SOL is `wrapped-solana`. */
export function priceId(t: RegToken): string | null {
  return t.coingeckoId;
}

const TTL_MS = 60_000;

/**
 * A CoinGecko price older than this is not used, and Jupiter then GeckoTerminal are asked instead. On 3 Dec 2026
 * CoinGecko's prices for two staking coins (dSOL, dfdvSOL) were 44 days old. The limit is our choice.
 */
export const MAX_PRICE_AGE_MS = 6 * 3_600_000;
const cache = new Map<string, { price: PriceUsd; exp: number }>();

/**
 * USD price for each mint. A mint with no known price is simply missing from the result:
 * callers must treat a missing price as "unknown", never as zero.
 */
export async function getPricesUsd(mints: string[]): Promise<Record<string, PriceUsd>> {
  const out: Record<string, PriceUsd> = {};
  const want: string[] = [];
  const now = Date.now();
  for (const m of new Set(mints)) {
    const hit = cache.get(m);
    if (hit && hit.exp > now) out[m] = hit.price;
    else want.push(m);
  }
  if (want.length === 0) return out;

  const put = (mint: string, usd: number, source: PriceUsd['source'], at: string) => {
    const price: PriceUsd = { usd, source, at };
    cache.set(mint, { price, exp: Date.now() + TTL_MS });
    out[mint] = price;
  };

  // 1. CoinGecko for every mint the registry gives an id for.
  const idOf = new Map<string, string>();
  for (const m of want) {
    const t = regToken(m);
    const id = t ? priceId(t) : null;
    if (id) idOf.set(m, id);
  }
  if (idOf.size > 0) {
    try {
      const prices = await cgSimplePrices([...idOf.values()]);
      const at = new Date().toISOString();
      for (const [mint, id] of idOf) {
        const p = prices[id];
        const usd = p?.usd;
        const fresh = typeof p?.last_updated_at !== 'number' || Date.now() - p.last_updated_at * 1000 <= MAX_PRICE_AGE_MS;
        if (fresh && typeof usd === 'number' && Number.isFinite(usd) && usd > 0) put(mint, usd, 'CoinGecko', at);
      }
    } catch {
      // CoinGecko did not answer: Jupiter and GeckoTerminal below cover every mint.
    }
  }

  // 2. Jupiter, then 3. GeckoTerminal, each for whatever is still missing.
  const fill = async (source: PriceUsd['source'], fetchPrices: (mints: string[]) => Promise<Record<string, number>>) => {
    const rest = want.filter((m) => !out[m]);
    if (rest.length === 0) return;
    try {
      const prices = await fetchPrices(rest);
      const at = new Date().toISOString();
      for (const mint of rest) {
        const usd = prices[mint];
        if (typeof usd === 'number' && Number.isFinite(usd) && usd > 0) put(mint, usd, source, at);
      }
    } catch {
      // A failed source leaves its mints to the next one. With none left, the caller shows them as unknown.
    }
  };
  await fill('Jupiter', jupPrices);
  await fill('GeckoTerminal', gtTokenPrices);
  return out;
}
