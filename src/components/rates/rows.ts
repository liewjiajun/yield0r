// One row of All rates: a venue from /api/yields or a liquidity pool from /api/lps.
// Pools are compare only. They never reach Top yields, suggestions or wallet totals: those read
// Venue lists, and a pool is never turned into a Venue.
import type { Family, Venue } from "@/lib/types";
import type { LpPool } from "@/lib/lp-types";

export type RateRow = { kind: "venue"; id: string; v: Venue } | { kind: "lp"; id: string; p: LpPool };

export type Category = "lending" | "staking" | "lp" | "other";

export const CATEGORY_LABEL: Record<Category, string> = {
  lending: "Lending",
  staking: "Liquid staking",
  lp: "Liquidity pool",
  other: "Other",
};

export const CATEGORIES: Category[] = ["lending", "staking", "lp", "other"];

export type RateSort = "rate" | "size";

export const SORT_LABEL: Record<RateSort, string> = {
  rate: "Rate",
  size: "Size",
};

/** "Can maxx": yes, the rows yield0r can move coins into; no, the compare only rows; "" for all. */
export type MoveFilter = "" | "yes" | "no";

export const MOVE_LABEL: Record<Exclude<MoveFilter, "">, string> = { yes: "Yes", no: "Compare only" };

export interface RateFilter {
  q: string;
  cat: Category | "";
  fam: Family | "";
  asset: string;
  venue: string;
  move: MoveFilter;
  sort: RateSort;
}

export const ALL_RATES: RateFilter = { q: "", cat: "", fam: "", asset: "", venue: "", move: "", sort: "rate" };

export const venueRow = (v: Venue): RateRow => ({ kind: "venue", id: v.id, v });
export const lpRow = (p: LpPool): RateRow => ({ kind: "lp", id: `lp:${p.address}`, p });

/** Every row in one list: venues first as they came, then pools. Sorting happens in view.ts. */
export function allRows(venues: Venue[], pools: LpPool[]): RateRow[] {
  return [...venues.map(venueRow), ...pools.map(lpRow)];
}
