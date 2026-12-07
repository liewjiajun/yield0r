// Daily price and volume candles for one pool, from GeckoTerminal's pool OHLCV endpoint
// (/networks/solana/pools/{pool}/ohlcv/day, docs.coingecko.com/reference/pool-ohlcv-contract-address).
// Read only. This is the price of one coin as traded in the pool and the pool's volume, not what a
// liquidity provider earned: fees, rewards and the price effect on a pool position are not in it.
//
// What the endpoint does, checked live without a key on 4 December 2026:
// - Rows are [unix seconds at 00:00 UTC, open, high, low, close, volume], newest first.
// - The newest row is the current UTC day while it is still trading, so it is left out here.
// - Days with no swaps are skipped (include_empty_intervals=false). They stay missing, never zero.
// - token=<mint> prices that coin, and the answer's meta.base.address is then that mint. An answer
//   for any other coin is refused. A mint that is not in the pool gets HTTP 400.
// - currency=usd gives prices in USD per 1 coin and volume in USD for the whole pool. The JitoSOL/SOL
//   Orca pool gave the same volume (1472560.93) priced from either side. currency=token gives volume
//   in the quote coin instead, so it is never used here.
// Calls go through gtGet: the public API without a key, CoinGecko's /onchain paths with one.
import bs58 from 'bs58';
import { gtBase, gtGet } from './geckoterminal';

export const DAY_MS = 86_400_000;
export const HISTORY_DAYS = 30;
/** Different pools fetched at once. A click beyond this gets "busy, try again" instead of a queue. */
export const MAX_ACTIVE_FETCHES = 3;
/** Pools kept in memory. The least recently used one is dropped first. */
export const MAX_CACHED_POOLS = 100;
const MAX_AGE_MS = 6 * 3_600_000;        // a finished day can still be corrected soon after 00:00 UTC
const RETRY_AFTER_FAIL_MS = 60_000;      // a failing pool is not asked again for a minute
// 30 finished days plus the current day plus one spare. Rows are distinct days, newest first, so 32
// rows always reach back past the start of the window even when some days had no swaps.
const ROWS = HISTORY_DAYS + 2;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface LpCandle {
  day: string;                   // YYYY-MM-DD, the UTC day the candle covers, 00:00 to 24:00 UTC
  open: number;                  // USD per 1 base coin
  high: number;
  low: number;
  close: number;
  volumeUsd: number;             // USD traded in this pool on that day, both directions
}

export interface LpCandleToken { mint: string; symbol: string | null; name: string | null }

export interface LpCandleHistory {
  address: string;
  base: LpCandleToken;           // the coin being priced
  quote: LpCandleToken;          // the other coin in the pool
  baseLabel: string;             // the name shown for the base coin
  priceUnit: string;             // "USD per 1 SOL"
  volumeUnit: 'USD';
  from: string;                  // first UTC day of the window
  to: string;                    // last UTC day of the window: yesterday in UTC when fetched
  daysInWindow: number;
  candles: LpCandle[];           // oldest first, only days the source has a candle for
  missingDays: string[];         // days in the window with no candle: no swaps recorded, or not tracked
  rejectedRows: number;          // rows dropped because a number was missing, not finite or inconsistent
  partial: boolean;              // true when any day of the window has no candle
  source: string;
  sourceUrl: string;
  via: 'GeckoTerminal public API' | 'CoinGecko API (onchain)';
  at: string;                    // when the source was asked
}

export interface LpCandleResult extends LpCandleHistory {
  stale: boolean;                // true when a refresh failed and an older copy is served
  staleReason: string | null;
}

export class LpHistoryBusyError extends Error {
  constructor() {
    super('Price history is already being fetched for several pools. Try again in a minute.');
    this.name = 'LpHistoryBusyError';
  }
}

/** A Solana account address: base58 text that decodes to exactly 32 bytes. Nothing else passes. */
export function isPoolAddress(s: unknown): s is string {
  if (typeof s !== 'string' || !BASE58.test(s)) return false;
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
}

export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** The finished UTC days to show: the 30 days before the current UTC day, oldest first. */
export function historyWindow(nowMs: number, days = HISTORY_DAYS): string[] {
  const today = Math.floor(nowMs / DAY_MS) * DAY_MS;
  const out: string[] = [];
  for (let i = days; i >= 1; i--) out.push(utcDay(today - i * DAY_MS));
  return out;
}

interface OhlcvMetaToken { address?: unknown; symbol?: unknown; name?: unknown }
export interface OhlcvBody {
  data?: { attributes?: { ohlcv_list?: unknown } };
  meta?: { base?: OhlcvMetaToken; quote?: OhlcvMetaToken };
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : null);

function token(t: OhlcvMetaToken | undefined): LpCandleToken | null {
  const mint = t?.address;
  if (!isPoolAddress(mint)) return null;
  return { mint, symbol: text(t?.symbol), name: text(t?.name) };
}

/** One row as a candle, or null when anything about it is wrong. */
function toCandle(row: unknown): LpCandle | null {
  if (!Array.isArray(row) || row.length < 6) return null;
  const nums = row.slice(0, 6);
  if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [ts, o, h, l, c, v] = nums as number[];
  if (!Number.isInteger(ts) || ts % 86_400 !== 0) return null;          // a day candle starts at 00:00 UTC
  if (!(o > 0 && h > 0 && l > 0 && c > 0) || v < 0) return null;
  const slack = h * 1e-9;                                               // float noise only
  if (h + slack < Math.max(o, c, l) || l - slack > Math.min(o, c, h)) return null;
  return { day: utcDay(ts * 1000), open: o, high: h, low: l, close: c, volumeUsd: v };
}

export interface ParseInput {
  address: string;
  baseMint: string;
  nowMs: number;
  baseSymbol?: string | null;    // the name the rest of the page uses for the base coin
  via?: LpCandleHistory['via'];
}

/**
 * Turns one OHLCV answer into the 30 finished UTC days before `nowMs`. The current day is left out.
 * Throws when the answer is not priced in the coin that was asked for.
 */
export function parseCandles(body: OhlcvBody, input: ParseInput): LpCandleHistory {
  const base = token(body?.meta?.base);
  const quote = token(body?.meta?.quote);
  if (!base || !quote) throw new Error('GeckoTerminal did not say which coins this pool prices.');
  if (base.mint !== input.baseMint) {
    throw new Error(`GeckoTerminal priced ${base.mint} instead of ${input.baseMint}, so these numbers are not shown.`);
  }
  const list = body?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) throw new Error('GeckoTerminal sent no candle list for this pool.');

  const window = historyWindow(input.nowMs);
  const inWindow = new Set(window);
  const byDay = new Map<string, LpCandle>();
  const doubled = new Set<string>();
  let rejected = 0;
  for (const row of list) {
    const c = toCandle(row);
    if (!c) {
      rejected++;
      continue;
    }
    if (!inWindow.has(c.day)) continue;                                 // the current day, or older than 30 days
    if (byDay.has(c.day)) doubled.add(c.day);
    else byDay.set(c.day, c);
  }
  // Two candles for one day cannot both be right: show neither, and count both as rejected.
  for (const d of doubled) {
    byDay.delete(d);
    rejected += list.filter((r) => toCandle(r)?.day === d).length;
  }
  const candles = window.filter((d) => byDay.has(d)).map((d) => byDay.get(d)!);
  const missingDays = window.filter((d) => !byDay.has(d));
  const label = text(input.baseSymbol) ?? base.symbol ?? base.mint;
  return {
    address: input.address,
    base,
    quote,
    baseLabel: label,
    priceUnit: `USD per 1 ${label}`,
    volumeUnit: 'USD',
    from: window[0],
    to: window[window.length - 1],
    daysInWindow: window.length,
    candles,
    missingDays,
    rejectedRows: rejected,
    partial: missingDays.length > 0,
    source: 'GeckoTerminal pool OHLCV, 1 day candles in USD',
    sourceUrl: `https://www.geckoterminal.com/solana/pools/${input.address}`,
    via: input.via ?? 'GeckoTerminal public API',
    at: new Date(input.nowMs).toISOString(),
  };
}

export function ohlcvPath(address: string, baseMint: string): string {
  if (!isPoolAddress(address) || !isPoolAddress(baseMint)) throw new Error('Not a Solana address.');
  return `/networks/solana/pools/${address}/ohlcv/day?aggregate=1&limit=${ROWS}&currency=usd&token=${baseMint}&include_empty_intervals=false`;
}

export type Getter = <T>(path: string) => Promise<T>;
const defaultGet: Getter = (path) => gtGet(path, 'high');
let active = 0;

/** Asks the source once. Throws LpHistoryBusyError when MAX_ACTIVE_FETCHES pools are already being fetched. */
export async function fetchPoolCandles(
  address: string,
  baseMint: string,
  opts: { baseSymbol?: string | null; get?: Getter; now?: () => number } = {},
): Promise<LpCandleHistory> {
  const path = ohlcvPath(address, baseMint);
  if (active >= MAX_ACTIVE_FETCHES) throw new LpHistoryBusyError();
  active++;
  try {
    const body = await (opts.get ?? defaultGet)<OhlcvBody>(path);
    const via = Object.keys(gtBase().headers).length ? 'CoinGecko API (onchain)' : 'GeckoTerminal public API';
    return parseCandles(body, { address, baseMint, baseSymbol: opts.baseSymbol, nowMs: (opts.now ?? Date.now)(), via });
  } finally {
    active--;
  }
}

interface Slot {
  value?: LpCandleHistory;
  fetchedAt: number;
  error?: Error;
  failedAt?: number;
  inflight?: Promise<LpCandleHistory>;
}
const slots = new Map<string, Slot>();   // insertion order is the use order

function touch(k: string, s: Slot): void {
  slots.delete(k);
  slots.set(k, s);
  while (slots.size > MAX_CACHED_POOLS) {
    const oldest = [...slots.entries()].find(([, v]) => !v.inflight)?.[0];
    if (oldest === undefined) break;
    slots.delete(oldest);
  }
}

/**
 * History for one pool priced in `baseMint`, kept in memory. Fresh means the window still ends
 * yesterday in UTC and the copy is under 6 hours old. Callers asking for the same pool at the same
 * time share one fetch. When a refresh fails the older copy is served and marked stale.
 */
export async function getPoolCandles(
  address: string,
  baseMint: string,
  opts: { baseSymbol?: string | null; get?: Getter; now?: () => number } = {},
): Promise<LpCandleResult> {
  const now = opts.now ?? Date.now;
  const k = `${address}:${baseMint}`;
  const s: Slot = slots.get(k) ?? { fetchedAt: 0 };
  touch(k, s);
  const yesterday = historyWindow(now()).at(-1);
  const served = (stale: boolean, reason: string | null): LpCandleResult => {
    const v = s.value!;
    const old = v.to !== yesterday;
    return { ...v, stale: stale || old, staleReason: reason ?? (old ? 'This copy is from an earlier UTC day.' : null) };
  };
  if (s.value && s.value.to === yesterday && now() - s.fetchedAt < MAX_AGE_MS) return served(false, null);
  if (!s.inflight && s.failedAt !== undefined && now() - s.failedAt < RETRY_AFTER_FAIL_MS) {
    if (s.value) return served(true, s.error?.message ?? 'The last refresh failed.');
    throw s.error ?? new Error('The last fetch failed.');
  }
  if (!s.inflight) {
    const p = fetchPoolCandles(address, baseMint, opts);
    s.inflight = p;
    p.then(
      (v) => { s.value = v; s.fetchedAt = now(); s.error = undefined; s.failedAt = undefined; },
      (e: unknown) => {
        if (e instanceof LpHistoryBusyError) return;                    // our own limit, not a source failure
        s.error = e instanceof Error ? e : new Error(String(e));
        s.failedAt = now();
      },
    ).finally(() => { s.inflight = undefined; });
  }
  try {
    await s.inflight;
    return served(false, null);
  } catch (e) {
    if (s.value) return served(true, e instanceof Error ? e.message : String(e));
    throw e;
  }
}

/** For tests. */
export function clearCandleCache(): void {
  slots.clear();
}
export const cachedPools = (): number => slots.size;
export const activeFetches = (): number => active;
