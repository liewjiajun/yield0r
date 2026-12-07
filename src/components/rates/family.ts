// Asset type of a coin by exact mint, from the shared registry. Used to sort pools into
// Stables, SOL or Other. A mint the registry does not list has no family.
import registry from "@/lib/registry.json";
import type { Family } from "@/lib/types";

const FAMILY = new Map<string, Family>((registry.tokens as { mint: string; family: Family }[]).map((t) => [t.mint, t.family]));

export function familyOf(mint: string): Family | undefined {
  return FAMILY.get(mint);
}
