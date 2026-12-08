// Coins by exact mint, from the shared registry. The interface reads it; it never writes it.
import registry from "@/lib/registry.json";
import type { Family } from "@/lib/types";

export interface RegistryCoin {
  mint: string;
  symbol: string;
  decimals: number;
  family: Family;
}

const BY_MINT = new Map<string, RegistryCoin>(
  (registry.tokens as RegistryCoin[]).map((t) => [t.mint, { mint: t.mint, symbol: t.symbol, decimals: t.decimals, family: t.family }]),
);

export function registryCoin(mint: string): RegistryCoin | undefined {
  return BY_MINT.get(mint);
}
