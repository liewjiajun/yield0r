// Pool shares held in a wallet: Raydium standard pool LP coins, read through Raydium's public API.
// Read only. One call per wallet read, for the coins the registry does not know, largest balance first.
//   GET https://api-v3.raydium.io/pools/info/lps?lps=<mint>,<mint>
//   data is an array in the order asked: the pool for a mint that is a Raydium LP coin, null otherwise.
// A share is shown only when its pool passes the same admission as a pool row's `move` (raydiumMove).
import { lpFeeYield } from '../lp-yield';
import type { Holding, LpSide } from '../types';
import type { LpPool } from '../lp-types';
import { withDeadline } from './cache';
import { getJson, shortUrl } from './http';
import { raydiumMove, readRaydiumPool, type RaydiumPool } from './lp-fees';
import { regToken, type PriceUsd } from './prices';

export const RAYDIUM_LPS_URL = 'https://api-v3.raydium.io/pools/info/lps';
export const MAX_LP_MINTS = 20;
export const LP_BUDGET_MS = 3000;
export const LP_FAILED_WARNING = 'Raydium did not answer, so pool shares in this wallet are not shown.';

export type LpGetter = (url: string, timeoutMs: number) => Promise<unknown>;
const defaultGet: LpGetter = (url, timeoutMs) => getJson(url, { timeoutMs, retries: 0 });

/** The mints worth asking Raydium about: not in the registry, not skipped, largest raw balance first, at most 20. */
export function lpCandidates(balances: Map<string, bigint>, skip: (mint: string) => boolean = () => false): string[] {
  return [...balances]
    .filter(([m, raw]) => raw > BigInt(0) && !regToken(m) && !skip(m))
    .sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] > b[1] ? -1 : 1))
    .slice(0, MAX_LP_MINTS)
    .map(([m]) => m);
}

/** One admitted pool for an LP coin the wallet holds. */
export interface LpShare { mint: string; raw: bigint; pool: RaydiumPool; lpDecimals: number }

/**
 * Asks Raydium once for the given mints. The answer is the admitted pools, or an error in plain words
 * when the call failed, was not marked success or did not give one entry per mint asked.
 */
export async function fetchLpPools(mints: string[], get: LpGetter = defaultGet, timeoutMs = LP_BUDGET_MS): Promise<{ pools: Map<string, RaydiumPool>; error?: string }> {
  const pools = new Map<string, RaydiumPool>();
  if (mints.length === 0) return { pools };
  const url = `${RAYDIUM_LPS_URL}?lps=${mints.join(',')}`;
  try {
    const body = (await get(url, timeoutMs)) as { success?: boolean; data?: (RaydiumPool | null)[] };
    if (body?.success !== true || !Array.isArray(body.data) || body.data.length !== mints.length) {
      return { pools, error: `Raydium ${shortUrl(url)}: answer not usable` };
    }
    body.data.forEach((x, i) => {
      // The pool must name the very LP coin asked for at this place in the list.
      if (x && x.lpMint?.address === mints[i]) pools.set(mints[i], x);
    });
    return { pools };
  } catch (e) {
    return { pools, error: `Raydium ${shortUrl(url)}: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}` };
  }
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** A non negative number as a decimal string cut (never rounded up) to `decimals` places. */
export function cutDecimal(x: number, decimals: number): string {
  const s = x.toFixed(Math.min(20, decimals + 3));
  const [whole, frac = ''] = s.split('.');
  const kept = frac.slice(0, decimals).replace(/0+$/, '');
  return kept ? `${whole}.${kept}` : whole;
}

/** The pool's fee yield as a yearly percent, by the pool rows' own rule, from Raydium's checked figures. */
export function poolFeeAprPct(x: RaydiumPool): number | null {
  const a = x.mintA?.address ?? '', b = x.mintB?.address ?? '';
  const row = { address: x.id ?? '', dex: 'Raydium', tokenA: { mint: a, symbol: '' }, tokenB: { mint: b, symbol: '' } } as LpPool;
  const fill = readRaydiumPool(x, row, new Date().toISOString());
  if (typeof fill === 'string') return null;
  return lpFeeYield({ fee7dUsd: fill.fee7dUsd ?? null, fee24hUsd: fill.fee24hUsd, tvlUsd: num(x.tvl) })?.pct ?? null;
}

/** A pool share held in the wallet, ready for pricing: the holding without its USD figures. Null when not admitted. */
export function lpShareHolding(mint: string, raw: bigint, x: RaydiumPool): { holding: Holding; sides: [LpSide, LpSide] } | null {
  const move = raydiumMove(x);
  if (typeof move === 'string' || move.lpMint !== mint) return null;
  const ta = regToken(x.mintA!.address!)!, tb = regToken(x.mintB!.address!)!;
  const lpAmount = num(x.lpAmount), amtA = num(x.mintAmountA), amtB = num(x.mintAmountB);
  if (lpAmount === null || !(lpAmount > 0) || amtA === null || amtA < 0 || amtB === null || amtB < 0) return null;
  const whole = Number(raw) / 10 ** move.lpDecimals;
  if (!(whole <= lpAmount)) return null;
  const share = whole / lpAmount;
  const a: LpSide = { mint: ta.mint, symbol: ta.symbol, amount: cutDecimal(share * amtA, ta.decimals) };
  const b: LpSide = { mint: tb.mint, symbol: tb.symbol, amount: cutDecimal(share * amtB, tb.decimals) };
  const s = raw.toString().padStart(move.lpDecimals + 1, '0');
  const frac = move.lpDecimals ? s.slice(s.length - move.lpDecimals).replace(/0+$/, '') : '';
  const amount = s.slice(0, s.length - move.lpDecimals) + (frac ? `.${frac}` : '');
  const holding: Holding = {
    id: `raydium-lp:${x.id}`, protocol: 'raydium-lp', venueId: null,
    token: { mint, symbol: `${ta.symbol}/${tb.symbol} LP`, name: `Raydium ${ta.symbol}/${tb.symbol} pool share`, decimals: move.lpDecimals, family: 'OTHER', coingeckoId: null },
    amount, amountRaw: raw.toString(), priceUsd: null, usd: null, priceSource: 'unknown',
    currentApy: 0, rateUnknown: true, earningPerYearUsd: null,
    lp: { pool: x.id!, dex: 'Raydium', a, b, feeAprPct: poolFeeAprPct(x) },
  };
  return { holding, sides: [a, b] };
}

/** Values a pool share from its two coins. Both prices are needed; otherwise the value stays null. */
export function priceLpHolding(h: Holding, prices: Record<string, PriceUsd | undefined>): Holding {
  if (!h.lp) return h;
  const pa = prices[h.lp.a.mint], pb = prices[h.lp.b.mint];
  if (!pa || !pb) return { ...h, usd: null, priceUsd: null, priceSource: 'unknown' };
  const usd = Number(h.lp.a.amount) * pa.usd + Number(h.lp.b.amount) * pb.usd;
  const amount = Number(h.amount);
  return {
    ...h, usd, priceUsd: amount > 0 ? usd / amount : null,
    priceSource: pa.source === pb.source ? pa.source : `${pa.source} and ${pb.source}`,
  };
}

export interface LpShares { holdings: Holding[]; mints: Set<string>; warning: string | null }

/**
 * The pool shares among a wallet's balances, not yet priced. One Raydium call inside the 3 s budget.
 * When Raydium fails or runs out of time there are no shares and one plain warning.
 */
export async function readLpShares(balances: Map<string, bigint>, opts: { get?: LpGetter; budgetMs?: number; skip?: (mint: string) => boolean } = {}): Promise<LpShares> {
  const budget = opts.budgetMs ?? LP_BUDGET_MS;
  const mints = lpCandidates(balances, opts.skip);
  const out: LpShares = { holdings: [], mints: new Set(), warning: null };
  if (mints.length === 0) return out;
  const got = await withDeadline(fetchLpPools(mints, opts.get ?? defaultGet, budget), budget);
  if (got.timedOut || got.error || !got.value || got.value.error) {
    out.warning = LP_FAILED_WARNING;
    return out;
  }
  for (const [mint, pool] of got.value.pools) {
    const made = lpShareHolding(mint, balances.get(mint)!, pool);
    if (!made) continue;
    out.holdings.push(made.holding);
    out.mints.add(mint);
  }
  return out;
}
