// Jupiter's price API: USD prices by mint, no key. Used for coins whose CoinGecko price is missing or stale.
// GET https://lite-api.jup.ag/price/v3?ids=<mint>,<mint> answers with one object keyed by mint; each value
// has `usdPrice`. A mint Jupiter does not know is simply missing. Checked on 10 Dec 2026 with 40 mints
// in one call, so no call asks for more than 40.
import { getJson, makeLimiter } from './http';

export const JUP_PRICE_URL = 'https://lite-api.jup.ag/price/v3';
export const JUP_PRICE_BATCH = 40;

const schedule = makeLimiter(() => 250);

export interface JupPriceRow { usdPrice?: unknown; liquidity?: unknown; blockId?: unknown; decimals?: unknown; priceChange24h?: unknown }

/** Each mint's `usdPrice` when it is a finite number above zero. Anything else is left out. */
export function parseJupPrices(body: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!body || typeof body !== 'object') return out;
  for (const [mint, row] of Object.entries(body as Record<string, JupPriceRow | null>)) {
    const usd = row?.usdPrice;
    if (typeof usd === 'number' && Number.isFinite(usd) && usd > 0) out[mint] = usd;
  }
  return out;
}

/** USD price per mint from Jupiter. 5 second timeout, no retry. A failed call throws. */
export async function jupPrices(mints: string[]): Promise<Record<string, number>> {
  const uniq = [...new Set(mints.filter(Boolean))];
  const out: Record<string, number> = {};
  for (let i = 0; i < uniq.length; i += JUP_PRICE_BATCH) {
    const part = uniq.slice(i, i + JUP_PRICE_BATCH);
    const url = `${JUP_PRICE_URL}?ids=${part.join(',')}`;
    const body = await schedule(() => getJson<unknown>(url, { timeoutMs: 5000, retries: 0 }));
    Object.assign(out, parseJupPrices(body));
  }
  return out;
}

export const JUP_PRICE_ATTRIBUTION = { label: 'Prices for coins CoinGecko does not cover by Jupiter', url: 'https://jup.ag' };
