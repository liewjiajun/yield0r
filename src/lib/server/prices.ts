// Contract: the exported signature below is fixed. The data lane owns the inside of this file
// and should make CoinGecko `simple/price` the first source, keeping GeckoTerminal as the fallback.
// This first version uses GeckoTerminal only, so that the move engine has prices from the start.

export interface PriceUsd {
  usd: number;
  source: 'CoinGecko' | 'GeckoTerminal';
  at: string;                    // ISO time fetched
}

const TTL_MS = 60_000;
const CHUNK = 25;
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
  for (let i = 0; i < want.length; i += CHUNK) {
    const part = want.slice(i, i + CHUNK);
    try {
      const res = await fetch(`https://api.geckoterminal.com/api/v2/simple/networks/solana/token_price/${part.join(',')}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
        cache: 'no-store',
      });
      if (!res.ok) continue;
      const body = (await res.json()) as { data?: { attributes?: { token_prices?: Record<string, string | null> } } };
      const at = new Date().toISOString();
      for (const [mint, raw] of Object.entries(body.data?.attributes?.token_prices ?? {})) {
        const usd = Number(raw);
        if (!raw || !Number.isFinite(usd) || usd <= 0) continue;
        const price: PriceUsd = { usd, source: 'GeckoTerminal', at };
        cache.set(mint, { price, exp: Date.now() + TTL_MS });
        out[mint] = price;
      }
    } catch {
      // A failed chunk leaves its mints out of the result. The caller shows them as unknown.
    }
  }
  return out;
}
