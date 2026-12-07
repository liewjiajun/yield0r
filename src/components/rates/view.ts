// Pure helpers for the home page overview and the rates table. Nothing here fetches or guesses.
import type { RiskFlag, RiskLevel, Venue } from "@/lib/types";

export const TOP_COUNT = 5;

/**
 * The overview at the top of the home page: the highest rates yield0r can move you to. A row whose
 * rate could not be measured, or that is compare only, is never part of it.
 */
export function topYields(venues: Venue[], n = TOP_COUNT): Venue[] {
  return venues
    .filter((v) => v.actionable && v.rateUnknown !== true && Number.isFinite(v.rate.apy))
    .sort((a, b) => b.rate.apy - a.rate.apy || a.name.localeCompare(b.name, "en-GB"))
    .slice(0, n);
}

const ORDER: Record<RiskLevel, number> = { danger: 0, caution: 1, info: 2 };

/** The worst level among the flags, or null when there are none. */
export function worstLevel(flags: RiskFlag[]): RiskLevel | null {
  if (flags.length === 0) return null;
  return flags.reduce((w, f) => (ORDER[f.level] < ORDER[w] ? f.level : w), flags[0].level);
}

const WORD: Partial<Record<RiskLevel, string>> = { caution: "Caution", danger: "Higher risk" };

/** One quiet word for a row: only for caution or danger. A note alone gets no word. */
export function riskWord(flags: RiskFlag[]): string | null {
  const w = worstLevel(flags);
  return w ? (WORD[w] ?? null) : null;
}
