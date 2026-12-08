// Pure helpers for the wallet window: the one summary line and the line about coins yield0r does not track.
import type { Portfolio } from "@/lib/types";
import { usdWhole } from "@/lib/client/format";

const finite = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);

/** "Earning about $52 a year now. Could earn about $239." Whole dollars; nothing is guessed. */
export function walletSummary(p: Pick<Portfolio, "earningPerYearUsd" | "bestPerYearUsd">): string {
  const now = p.earningPerYearUsd;
  if (!finite(now)) return "What this wallet earns cannot be added up, because some prices are missing.";
  const best = p.bestPerYearUsd;
  if (!finite(best)) return `Earning about ${usdWhole(now)} a year now.`;
  if (finite(best) && Math.round(best) > Math.round(now)) return `Earning about ${usdWhole(now)} a year now. Could earn about ${usdWhole(best)}.`;
  return `Earning about ${usdWhole(now)} a year. Already in the best places.`;
}

/** The coins yield0r does not track, in one short line, or null when there are none. */
export function otherCoins(p: Pick<Portfolio, "otherTokens" | "otherUsd">): string | null {
  const n = p.otherTokens;
  if (!(n > 0)) return null;
  const coins = `${n} other ${n === 1 ? "coin" : "coins"}`;
  if (finite(p.otherUsd)) return `Plus ${coins} worth about ${usdWhole(p.otherUsd)}.`;
  return `${coins[0].toUpperCase()}${coins.slice(1)} here ${n === 1 ? "is" : "are"} not tracked yet.`;
}

/** The window status line: when it was read, and the tracked total. */
export function walletStatus(p: Pick<Portfolio, "totalUsd">, read: string, sample = false): string {
  const total = finite(p.totalUsd) ? ` Worth ${usdWhole(p.totalUsd)} in coins yield0r tracks.` : "";
  return `${sample ? "Sample wallet. " : ""}Read ${read}.${total}`;
}

