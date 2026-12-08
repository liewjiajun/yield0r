// Pure helpers for the pool comparison page: filters, order and the words for each figure.
// Nothing here fetches, guesses or fills a gap. A value the source did not give stays missing,
// and missing is never shown as zero.
import type { LpComparison, LpPool, LpResponse } from "@/lib/lp-types";
import { usd } from "@/lib/math";
import { lpFeeYield, lpFeeYield7d } from "@/lib/lp-yield";
import { pct } from "@/lib/client/format";

export type PoolKind = LpPool["kind"];
export type PoolOrder = "fee" | "liquidity" | "volume" | "pair";

export interface PoolFilter {
  q: string;
  dex: string;          // "" means every exchange
  kind: PoolKind | "";  // "" means every design
  order: PoolOrder;
}

export const NO_FILTER: PoolFilter = { q: "", dex: "", kind: "", order: "fee" };

/** Text for a value the source did not give. Never "0", never "none". */
export const MISSING = "Not reported";

/** A number the page can show. null, undefined, NaN and Infinity are all missing. */
export function known(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

export const KIND_LABEL: Record<PoolKind, string> = {
  full: "Full range",
  concentrated: "Concentrated",
  other: "Other design",
};

export const KIND_NOTE: Record<PoolKind, string> = {
  full: "Liquidity is spread across every price.",
  concentrated: "Each position chooses a price range.",
  other: "The pool design is not identified as full range or concentrated.",
};

export const ORDER_LABEL: Record<PoolOrder, string> = {
  fee: "Highest fee yield first",
  liquidity: "Most liquidity first",
  volume: "Most 24 hour volume first",
  pair: "Pair name, A to Z",
};

/** The one caveat the pool list shows by default, under its header. The general meaning is the Fee yield tooltip in tips.ts. */
export const FEE_WINDOW =
  "Fee yield uses the last 24 hours of trading fees over liquidity, times 365. A pool with no 24 hour figure uses its last 7 days instead.";

/**
 * Fee yield as a yearly percent, by the one rule in lp-yield.ts: the last 24 hours of fees over liquidity, else 7 days.
 * Only from a real fee and a real liquidity above zero. Anything else is missing, never zero.
 */
export function feeYieldPct(p: Pick<LpPool, "fee24hUsd" | "fee7dUsd" | "tvlUsd">): number | null {
  return lpFeeYield(p)?.pct ?? null;
}

/** The Details sentence that names the window, and the 7 day figure when the headline is 24 hours. */
export function feeWindowLine(p: Pick<LpPool, "fee24hUsd" | "fee7dUsd" | "tvlUsd">): string {
  const fy = lpFeeYield(p);
  if (fy === null) return "Fee yield: not reported, because the source gave no fee figure or no pool size.";
  const head = `Fee yield from the last ${fy.window === "7d" ? "7 days" : "24 hours"} of fees over pool size, as a yearly rate.`;
  const week = fy.window === "24h" ? lpFeeYield7d(p) : null;
  return week === null ? head : `${head} Over the last 7 days it was ${pct(week)}.`;
}

export function pairName(p: LpPool): string {
  return `${p.tokenA.symbol} / ${p.tokenB.symbol}`;
}

/** Every exchange in the list with how many pools it has, A to Z. */
export function dexOptions(pools: LpPool[]): { dex: string; n: number }[] {
  const count = new Map<string, number>();
  for (const p of pools) count.set(p.dex, (count.get(p.dex) ?? 0) + 1);
  return [...count.entries()].map(([dex, n]) => ({ dex, n })).sort((a, b) => a.dex.localeCompare(b.dex, "en-GB"));
}

function haystack(p: LpPool): string {
  return [p.tokenA.symbol, p.tokenB.symbol, `${p.tokenA.symbol}/${p.tokenB.symbol}`, p.dex, p.tokenA.mint, p.tokenB.mint, p.address]
    .join(" ")
    .toLowerCase();
}

/** Every word of the search must appear in the pair, the exchange, a mint or the pool address. */
export function matches(p: LpPool, q: string): boolean {
  const words = q.toLowerCase().split(/[\s/]+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = haystack(p);
  return words.every((w) => hay.includes(w));
}

/** Larger first; a missing value goes after every known one. */
function byKnownDesc(a: number | null, b: number | null): number {
  const ka = known(a), kb = known(b);
  if (ka && kb) return b - a;
  return Number(kb) - Number(ka);
}

export function sortPools(pools: LpPool[], order: PoolOrder): LpPool[] {
  const tie = (a: LpPool, b: LpPool) => pairName(a).localeCompare(pairName(b), "en-GB") || a.address.localeCompare(b.address);
  return [...pools].sort((a, b) => {
    if (order === "fee") return byKnownDesc(feeYieldPct(a), feeYieldPct(b)) || byKnownDesc(a.tvlUsd, b.tvlUsd) || tie(a, b);
    if (order === "liquidity") return byKnownDesc(a.tvlUsd, b.tvlUsd) || tie(a, b);
    if (order === "volume") return byKnownDesc(a.volume24hUsd, b.volume24hUsd) || tie(a, b);
    return tie(a, b);
  });
}

export function applyFilter(pools: LpPool[], f: PoolFilter): LpPool[] {
  return sortPools(
    pools.filter((p) => matches(p, f.q) && (!f.dex || p.dex === f.dex) && (!f.kind || p.kind === f.kind)),
    f.order,
  );
}

export function isFiltered(f: PoolFilter): boolean {
  return f.q.trim() !== "" || f.dex !== "" || f.kind !== "";
}

// Formatting. Each returns null for a missing value so the component can show MISSING in its own style.

/** Pool sized dollars: $840K, $12.3M. Under $1,000 the exact amount. */
export function usdSize(n: number | null | undefined): string | null {
  if (!known(n)) return null;
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${Math.round(n / 1e3).toLocaleString("en-GB")}K`;
  return usd(n);
}

/** Exact dollars with cents, for fees: $11,250.40. */
export function usdExact(n: number | null | undefined): string | null {
  if (!known(n)) return null;
  return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** A coin price: two decimals from $1, four significant figures under it. */
export function usdPrice(n: number | null | undefined): string | null {
  if (!known(n)) return null;
  const a = Math.abs(n);
  const body =
    a >= 1 || a === 0
      ? a.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : a.toLocaleString("en-GB", { maximumSignificantDigits: 4, maximumFractionDigits: 20 });
  return (n < 0 ? "-$" : "$") + body;
}

export function percent(n: number | null | undefined, digits = 2): string | null {
  if (!known(n)) return null;
  return `${n.toFixed(digits)}%`;
}

/** A change with its sign: +1.20%, -0.84%, 0.00%. */
export function signedPercent(n: number | null | undefined, digits = 2): string | null {
  if (!known(n)) return null;
  const s = n.toFixed(digits);
  const zero = Number(s) === 0;
  return `${n > 0 && !zero ? "+" : ""}${zero ? (0).toFixed(digits) : s}%`;
}

export function count(n: number | null | undefined): string | null {
  if (!known(n)) return null;
  return Math.round(n).toLocaleString("en-GB");
}

/** "4 Dec 2026, 14:02 GMT+8" in the reader's own clock, with the zone named so the time is never ambiguous. */
export function stamp(iso: string | null | undefined): string | null {
  const t = Date.parse(iso ?? "");
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
  return `${day}, ${time}`;
}

/** Whole days from one time to another, or null when either is missing or the order is wrong. */
export function daysBetween(fromIso: string | null | undefined, toIso: string | null | undefined): number | null {
  const a = Date.parse(fromIso ?? ""), b = Date.parse(toIso ?? "");
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.floor((b - a) / 86_400_000);
}

/**
 * What the page may say about 30 days in this pool against holding its two coins.
 * The net return is never measured: yield0r has no record of positions, fees earned or incentives paid.
 * A price effect is shown only when the data supplied one and the pool is full range, because the
 * model is a full range constant product model and applies to nothing else.
 */
export type VsHolding =
  | { k: "modelled"; c: LpComparison }
  | { k: "concentrated" }
  | { k: "full-none" }
  | { k: "other" };

export function vsHolding(p: LpPool): VsHolding {
  if (p.kind === "concentrated") return { k: "concentrated" };
  if (p.kind === "full") {
    const c = p.comparison;
    if (c && known(c.priceEffectPct) && stamp(c.startAt) && stamp(c.endAt)) return { k: "modelled", c };
    return { k: "full-none" };
  }
  return { k: "other" };
}

const KINDS: ReadonlySet<string> = new Set(["full", "concentrated", "other"]);
const str = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
const coin = (x: unknown) => {
  const c = x as { mint?: unknown; symbol?: unknown } | null;
  return !!c && str(c.mint) && str(c.symbol);
};

/** A row the page can draw without guessing: an address, two named coins, a known design, a source and a time. */
export function readablePool(x: unknown): x is LpPool {
  const p = x as Partial<Record<keyof LpPool, unknown>> | null;
  return (
    !!p && str(p.address) && str(p.dex) && coin(p.tokenA) && coin(p.tokenB) && str(p.kind) && KINDS.has(p.kind) && str(p.source) &&
    str(p.at) && Number.isFinite(Date.parse(p.at))
  );
}

/**
 * The response as the page can use it, or a plain sentence saying why not. A pool row that cannot be
 * read is left out and a note says how many, so a half empty row never looks like real figures.
 */
export function readResponse(data: unknown): { ok: true; data: LpResponse } | { ok: false; error: string } {
  const d = data as { at?: unknown; pools?: unknown; warnings?: unknown } | null;
  if (!d || typeof d.at !== "string" || !Array.isArray(d.pools) || !Array.isArray(d.warnings)) {
    return { ok: false, error: "The pool list came back in a shape this page cannot read." };
  }
  const pools = d.pools.filter(readablePool);
  const warnings = d.warnings.filter((w): w is string => typeof w === "string");
  const dropped = d.pools.length - pools.length;
  if (dropped > 0) {
    warnings.push(`${dropped} ${dropped === 1 ? "pool was" : "pools were"} left out because the data for ${dropped === 1 ? "it" : "them"} was incomplete.`);
  }
  return { ok: true, data: { at: d.at, pools, warnings } };
}
