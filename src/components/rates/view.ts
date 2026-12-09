// Pure helpers for the home page overview and the rates table. Nothing here fetches or guesses.
import type { Family, RiskFlag, RiskLevel, Venue } from "@/lib/types";
import { riskTip } from "@/lib/client/tips";
import { lpFeeYield } from "@/lib/lp-yield";
import { type Category, type RateFilter, type RateRow, type RateSort, CATEGORY_LABEL, ALL_RATES } from "./rows";

export const TOP_COUNT = 5;

/**
 * The overview at the top of the home page: the highest rates yield0r can move you to. A row whose
 * rate could not be measured, or that is compare only, is never part of it.
 */
export function topYields(venues: Venue[], n = TOP_COUNT): Venue[] {
  return venues
    .filter((v) => v.actionable && v.rateUnknown !== true && Number.isFinite(v.rate.apy) && !addsLittle(v, venues))
    .sort((a, b) => b.rate.apy - a.rate.apy || a.name.localeCompare(b.name, "en-GB"))
    .slice(0, n);
}

/** How many rows each list of Top yields shows. */
export const TOP_PER_FAMILY = 3;

/** The two short lists of Top yields: Stables (family USD) and SOL (family SOL). */
export const TOP_FAMILIES: { family: Family; label: string }[] = [
  { family: "USD", label: "Stables" },
  { family: "SOL", label: "SOL" },
];

/**
 * One list of Top yields: the same rules as `topYields` (movable, measured, not a near copy of a staking
 * row), for one family only. A near copy is judged against every row, not only this family's.
 */
export function topByFamily(venues: Venue[], family: Family, n = TOP_PER_FAMILY): Venue[] {
  return topYields(venues, venues.length)
    .filter((v) => v.family === family)
    .slice(0, n);
}

/** Lending a staking coin must beat just holding it by this much (in percent a year) to make Top yields. */
export const LEND_OVER_HOLD = 0.1;

/**
 * True for a lending row of a staking coin that pays less than LEND_OVER_HOLD more than holding that coin
 * (its own staking rate). Such a row reads as a duplicate of the staking row. Unknown staking rates never hide a row.
 */
export function addsLittle(v: Venue, venues: Venue[]): boolean {
  if (v.protocol === "lst") return false;
  const hold = venues.find((x) => x.protocol === "lst" && x.receipt?.mint === v.deposit.mint);
  if (!hold || hold.rateUnknown === true || !Number.isFinite(hold.rate.apy)) return false;
  return v.rate.apy - hold.rate.apy < LEND_OVER_HOLD;
}

const ORDER: Record<RiskLevel, number> = { danger: 0, caution: 1, info: 2 };

/** The worst level among the flags, or null when there are none. */
export function worstLevel(flags: RiskFlag[]): RiskLevel | null {
  if (flags.length === 0) return null;
  return flags.reduce((w, f) => (ORDER[f.level] < ORDER[w] ? f.level : w), flags[0].level);
}

/** One quiet word for a row: only for caution or danger. A note alone gets no word. Its tooltip is in tips.ts. */
export function riskWord(flags: RiskFlag[]): string | null {
  return riskTip(flags)?.word ?? null;
}

// ---------- All rates: one list of every rate, with filters ----------
// Invariant: a rate that is missing (a staking coin not measured, a pool with no fee or no size) is
// never shown as zero and always sorts after every known rate, whatever the order.

const finite = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);

/** Names of lending markets and their vaults: a watch row naming one of these is lending. */
const LENDING_NAMES = /\b(lend|lending|kamino|save|marginfi|loopscale|drift|project 0|solend)\b/i;

/** What kind of yield a row is. Watch rows are read from their own name; anything unclear is Other. */
export function categoryOf(r: RateRow): Category {
  if (r.kind === "lp") return "lp";
  const v = r.v;
  if (v.protocol === "jupiter-lend" || v.protocol === "kamino-lend") return "lending";
  if (v.protocol === "lst") return "staking";
  if (v.protocol === "watch") {
    const text = `${v.protocolName} ${v.name}`;
    if (LENDING_NAMES.test(text)) return "lending";
    // A single coin pool that takes plain SOL and is not a lending market is SOL staking.
    if (v.deposit.symbol === "SOL") return "staking";
  }
  return "other";
}

export { lpFeeYield, lpFeeYield7d } from "@/lib/lp-yield";

/** The rate a row ranks by, or null when it is not known. */
export function rowRate(r: RateRow): number | null {
  if (r.kind === "lp") return lpFeeYield(r.p)?.pct ?? null;
  return r.v.rateUnknown === true || !finite(r.v.rate.apy) ? null : r.v.rate.apy;
}

export function rowSize(r: RateRow): number | null {
  const n = r.kind === "lp" ? r.p.tvlUsd : r.v.tvlUsd;
  return finite(n) ? n : null;
}

/** "You earn": what kind of money the rate is. */
export function earnWord(r: RateRow): string {
  if (r.kind === "lp") return finite(r.p.rewardAprPct) && r.p.rewardAprPct > 0 ? "Trading fees + incentives" : "Trading fees";
  const c = categoryOf(r);
  if (c === "lending") return "Interest";
  if (c === "staking") return "Staking rewards";
  return "Rate set by the venue";
}

/** Asset type of a row. A pool takes the family of its coins when both agree, else Other. */
export function rowFamily(r: RateRow, familyOf: (mint: string) => Family | undefined): Family {
  if (r.kind === "venue") return r.v.family;
  const a = familyOf(r.p.tokenA.mint), b = familyOf(r.p.tokenB.mint);
  return a && a === b ? a : "OTHER";
}

export function rowSymbols(r: RateRow): string[] {
  if (r.kind === "lp") return [r.p.tokenA.symbol, r.p.tokenB.symbol];
  const v = r.v;
  return v.protocol === "lst" && v.receipt ? [v.receipt.symbol] : [v.deposit.symbol];
}

export function rowVenue(r: RateRow): string {
  return r.kind === "lp" ? r.p.dex : r.v.protocolName;
}

export function rowName(r: RateRow): string {
  return r.kind === "lp" ? `${r.p.tokenA.symbol} / ${r.p.tokenB.symbol}` : r.v.name;
}

function hay(r: RateRow): string {
  const pair = r.kind === "lp" ? `${r.p.tokenA.symbol}/${r.p.tokenB.symbol}` : "";
  return [...rowSymbols(r), rowVenue(r), rowName(r), pair, CATEGORY_LABEL[categoryOf(r)]].join(" ").toLowerCase();
}

/** Every word of the search must appear in the coin, venue, pair or category. */
export function rowMatches(r: RateRow, q: string): boolean {
  const words = q.toLowerCase().split(/[\s/]+/).filter(Boolean);
  if (words.length === 0) return true;
  const h = hay(r);
  return words.every((w) => h.includes(w));
}

/** Larger first; missing after every known value. */
function desc(a: number | null, b: number | null): number {
  if (a !== null && b !== null) return b - a;
  return Number(b !== null) - Number(a !== null);
}

export function sortRows(rows: RateRow[], sort: RateSort): RateRow[] {
  const key = sort === "size" ? rowSize : rowRate;
  return [...rows].sort(
    (a, b) => desc(key(a), key(b)) || desc(rowRate(a), rowRate(b)) || rowName(a).localeCompare(rowName(b), "en-GB") || a.id.localeCompare(b.id),
  );
}

/** True when yield0r can move coins into this row: a movable venue, or a pool that carries `move`. */
export function rowMovable(r: RateRow): boolean {
  return r.kind === "lp" ? Boolean(r.p.move) : r.v.actionable && r.v.protocol !== "watch";
}

export function filterRows(rows: RateRow[], f: RateFilter, familyOf: (mint: string) => Family | undefined): RateRow[] {
  const kept = rows.filter(
    (r) =>
      (!f.cat || categoryOf(r) === f.cat) &&
      (!f.fam || rowFamily(r, familyOf) === f.fam) &&
      (!f.asset || rowSymbols(r).includes(f.asset)) &&
      (!f.venue || rowVenue(r) === f.venue) &&
      (!f.move || rowMovable(r) === (f.move === "yes")) &&
      rowMatches(r, f.q),
  );
  return sortRows(kept, f.sort);
}

export function isRateFiltered(f: RateFilter): boolean {
  return f.q.trim() !== "" || f.cat !== "" || f.fam !== "" || f.asset !== "" || f.venue !== "" || f.move !== "";
}

export function clearRateFilter(f: RateFilter): RateFilter {
  return { ...ALL_RATES, sort: f.sort };
}

const az = (a: string, b: string) => a.localeCompare(b, "en-GB");

/** The choices each select offers, from the rows present. */
export function rateOptions(rows: RateRow[]): { cats: Category[]; assets: string[]; venues: string[] } {
  const cats = new Set(rows.map(categoryOf));
  return {
    cats: (["lending", "staking", "lp", "other"] as Category[]).filter((c) => cats.has(c) || c !== "other"),
    assets: [...new Set(rows.flatMap(rowSymbols))].sort(az),
    venues: [...new Set(rows.map(rowVenue))].sort(az),
  };
}
