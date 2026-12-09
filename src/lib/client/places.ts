// The "Where to?" list for one holding, and the one line that says when a move changes what you hold.
// Pure functions: no fetching, no guessing. A rate that is not known stays null and sorts last.
import type { Family, Holding, RiskFlag, Venue } from "@/lib/types";
import type { LpPool } from "@/lib/lp-types";
import { categoryOf, lpFeeYield } from "@/components/rates/view";
import { venueRow, type Category } from "@/components/rates/rows";
import type { Destination } from "./move";

export type PlaceCategory = Exclude<Category, "other"> | "wallet";

export interface Place {
  id: string;
  to: Destination;
  name: string;
  cat: PlaceCategory;
  /** Yearly percent, or null when not known. For a pool this is its fee yield. */
  rate: number | null;
  /** Which word explains the rate: a venue's rate, a pool's fee yield, or none (taking both coins out). */
  rateKind: "rate" | "fee" | "none";
  risk: RiskFlag[];
  /** "swaps to JitoSOL" or "becomes SOL and USDC", only when the coin you end with is not the coin you hold. */
  tag: string | null;
  /** Mints for the logos: one coin, or the two coins of a pool. */
  logos: { mint: string; symbol: string }[];
}

export interface Places {
  places: Place[];
  /** Venues left out because they carry a Higher risk flag. */
  dangerOut: number;
}

const finite = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);
const isDanger = (flags: RiskFlag[]) => flags.some((f) => f.level === "danger");

/** The coin you hold once the money is in the venue: the staking coin for staking, else the deposit coin. */
export const venueCoin = (v: Venue) => (v.protocol === "lst" && v.receipt ? v.receipt : v.deposit);

/** The pool's name as one place: "SOL/USDC pool on Raydium". */
export const poolName = (p: Pick<LpPool, "tokenA" | "tokenB" | "dex">) => `${p.tokenA.symbol}/${p.tokenB.symbol} pool on ${p.dex}`;

/** True when the holding already sits in this venue, or is this staking coin sitting in the wallet. */
function sitsIn(h: Holding, v: Venue): boolean {
  if (h.venueId !== null && h.venueId === v.id) return true;
  return v.protocol === "lst" && venueCoin(v).mint === h.token.mint && (h.protocol === "wallet" || h.protocol === "lst");
}

function venuePlace(h: Holding, v: Venue): Place {
  const coin = venueCoin(v);
  const cat = categoryOf(venueRow(v));
  return {
    id: v.id,
    to: { kind: "venue", venue: v },
    name: v.name,
    cat: cat === "staking" ? "staking" : "lending",
    rate: v.rateUnknown === true || !finite(v.rate.apy) ? null : v.rate.apy,
    rateKind: "rate",
    risk: v.risk,
    tag: coin.mint === h.token.mint ? null : `swaps to ${coin.symbol}`,
    logos: [{ mint: coin.mint, symbol: coin.symbol }],
  };
}

function poolPlace(p: LpPool): Place {
  return {
    id: `lp:${p.address}`,
    to: { kind: "pool", pool: p },
    name: poolName(p),
    cat: "lp",
    rate: lpFeeYield(p)?.pct ?? null,
    rateKind: "fee",
    risk: [],
    tag: `becomes ${p.tokenA.symbol} and ${p.tokenB.symbol}`,
    logos: [p.tokenA, p.tokenB],
  };
}

/** Larger first; unknown after every known rate; then by name. */
function byRate(a: Place, b: Place): number {
  if (a.rate !== null && b.rate !== null && a.rate !== b.rate) return b.rate - a.rate;
  if ((a.rate === null) !== (b.rate === null)) return a.rate === null ? 1 : -1;
  return a.name.localeCompare(b.name, "en-GB") || a.id.localeCompare(b.id);
}

/**
 * Every place this holding can go, highest rate first, unknown rates last. Venues must be actionable, not
 * compare only, free of a Higher risk flag and not where the holding already is. Pools must carry `move`.
 * A pool share is offered no pool at all: a move from one pool straight into another is not built, so the
 * row could only end in a refusal. It gets "Take both coins out" as its first line.
 */
export function destinationsFor(h: Holding, venues: Venue[], pools: LpPool[]): Places {
  let dangerOut = 0;
  const kept: Place[] = [];
  for (const v of venues) {
    if (!v.actionable || v.protocol === "watch" || sitsIn(h, v)) continue;
    if (isDanger(v.risk)) {
      dangerOut++;
      continue;
    }
    kept.push(venuePlace(h, v));
  }
  for (const p of pools) {
    if (!p.move || h.lp) continue;
    kept.push(poolPlace(p));
  }
  kept.sort(byRate);
  if (h.lp) {
    const both: Place = {
      id: "both",
      to: { kind: "both" },
      name: "Take both coins out",
      cat: "wallet",
      rate: null,
      rateKind: "none",
      risk: [],
      tag: null,
      logos: [h.lp.a, h.lp.b],
    };
    kept.unshift(both);
  }
  return { places: kept, dangerOut };
}

/** Every word of the search must appear in the name, the coins, the category or the tag. */
export function placeMatches(p: Place, q: string, catLabel: string): boolean {
  const words = q.toLowerCase().split(/[\s/]+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [p.name, catLabel, p.tag ?? "", ...p.logos.map((l) => l.symbol)].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** "1 place with a Higher risk flag is left out." or null when none are. */
export function dangerLine(n: number): string | null {
  if (n <= 0) return null;
  return n === 1 ? "1 place with a Higher risk flag is left out." : `${n} places with a Higher risk flag are left out.`;
}

const FOLLOWS: Record<Family, string> = {
  SOL: "Its value moves with the SOL price.",
  USD: "Its value follows the US dollar.",
  OTHER: "Its value moves with its own price.",
};

/** How the holding is named in the line: a coin, or "your SOL/USDC pool share". */
const heldName = (h: Holding) => (h.lp ? `your ${h.lp.a.symbol}/${h.lp.b.symbol} pool share` : h.token.symbol);

/**
 * The one always visible line when a move changes what the user holds, or null when it stays in the same
 * kind of coin. Into a pool it names the pool and the two risks; to another kind of coin it says what its
 * value follows.
 */
export function exposureLine(h: Holding, to: Destination): string | null {
  if (to.kind === "pool") {
    const p = to.pool;
    return `You will hold a share of the ${p.tokenA.symbol}/${p.tokenB.symbol} pool on ${p.dex}, half of each to start. If their prices move apart you can end with less than holding them. Fees are not guaranteed.`;
  }
  if (to.kind === "both") {
    if (!h.lp) return null;
    return `You will hold ${h.lp.a.symbol} and ${h.lp.b.symbol} instead of ${heldName(h)}.`;
  }
  const v = to.venue;
  const coin = venueCoin(v);
  if (coin.mint === h.token.mint) return null;
  const sameKind = !h.lp && h.token.family === coin.family && coin.family !== "OTHER";
  if (sameKind) return null;
  return `You will hold ${coin.symbol} instead of ${heldName(h)}. ${FOLLOWS[coin.family]}`;
}

/** True when the move stays in one kind of coin and no pool is involved: only then is payback shown. */
export function staysInKind(h: Holding, to: Destination): boolean {
  return to.kind === "venue" && !h.lp && exposureLine(h, to) === null;
}

/** "Where to?" in groups: a pool share's "Take both coins out" first, then same kind of coin, then the rest. */
export interface PlaceGroups {
  lead: Place[];
  same: Place[];
  change: Place[];
}

/**
 * Splits places into their groups, each highest rate first with unknown rates last. Same kind means the move
 * does not change what you hold (`staysInKind`); pools and every other move change it.
 */
export function groupPlaces(h: Holding, list: Place[]): PlaceGroups {
  const g: PlaceGroups = { lead: [], same: [], change: [] };
  for (const p of list) {
    if (p.to.kind === "both") g.lead.push(p);
    else if (staysInKind(h, p.to)) g.same.push(p);
    else g.change.push(p);
  }
  g.same.sort(byRate);
  g.change.sort(byRate);
  return g;
}

/** The first `n` places across the groups, in order: lead, same, change. A group may end up empty. */
export function firstPlaces(g: PlaceGroups, n: number): PlaceGroups {
  const lead = g.lead.slice(0, n);
  const same = g.same.slice(0, Math.max(0, n - lead.length));
  const change = g.change.slice(0, Math.max(0, n - lead.length - same.length));
  return { lead, same, change };
}

export const groupSize = (g: PlaceGroups) => g.lead.length + g.same.length + g.change.length;

/** The name of a place a "Move here" button points at: "vSOL staking", "SOL/USDC pool on Raydium". */
export const targetName = (to: Destination): string =>
  to.kind === "venue" ? to.venue.name : to.kind === "pool" ? poolName(to.pool) : "your wallet";

/** One holding that can go to a chosen place, and whether the move keeps the same kind of coin. */
export interface Mover {
  h: Holding;
  same: boolean;
}

/** Larger value first; an unknown value after every known one; then by symbol. */
function byValue(a: Mover, b: Mover): number {
  const x = finite(a.h.usd) ? a.h.usd : null;
  const y = finite(b.h.usd) ? b.h.usd : null;
  if (x !== null && y !== null && x !== y) return y - x;
  if ((x === null) !== (y === null)) return x === null ? 1 : -1;
  return a.h.token.symbol.localeCompare(b.h.token.symbol, "en-GB") || a.h.id.localeCompare(b.h.id);
}

/**
 * "Move what?": the holdings that can go to one chosen place, same kind of coin first, then by value. Left out:
 * the holding already in that place, a pool share when the place is a pool, and anything when the place cannot
 * take coins (compare only, a pool without `move`, taking both coins out).
 */
export function moversFor(holdings: Holding[], to: Destination): Mover[] {
  if (to.kind === "both") return [];
  if (to.kind === "venue" && (!to.venue.actionable || to.venue.protocol === "watch")) return [];
  if (to.kind === "pool" && !to.pool.move) return [];
  const kept: Mover[] = [];
  for (const h of holdings) {
    if (to.kind === "venue" && sitsIn(h, to.venue)) continue;
    if (to.kind === "pool" && h.lp) continue;
    kept.push({ h, same: staysInKind(h, to) });
  }
  return kept.sort((a, b) => Number(b.same) - Number(a.same) || byValue(a, b));
}
