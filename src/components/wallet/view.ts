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

/** The server's note that tiny holdings were left out: "1 holding worth under $1 is not shown." */
export const isSmallNote = (w: string) => /^\d+ holdings? worth under \$1 (is|are) not shown\.$/.test(w);

/**
 * A server note about a data source (a source that did not answer, a price or history it lacked, a figure
 * worked out another way) or about a risk flag. Neither shows on screen; both stay in the API answer.
 */
export const isSourceNote = (w: string) =>
  /did not (return|answer)|could not be read|CoinGecko|GeckoTerminal|DefiLlama|Raydium|position list|price history|still being measured|too noisy|danger flag/.test(w);

/** That note, if the wallet has one. It belongs in the status line, not in a yellow box. */
export const smallNote = (warnings: string[]): string | null => warnings.find(isSmallNote) ?? null;

/** The window status line: when it was read, the tracked total, and the tiny holdings left out. */
export function walletStatus(p: Pick<Portfolio, "totalUsd">, read: string, sample = false, small: string | null = null): string {
  const total = finite(p.totalUsd) ? ` Worth ${usdWhole(p.totalUsd)} in coins yield0r tracks.` : "";
  return `${sample ? "Sample wallet. " : ""}Read ${read}.${total}${small ? ` ${small}` : ""}`;
}


/** What "Move here" says in the wallet box when no wallet is loaded. */
export const NO_WALLET_HINT = "Connect or paste a wallet first. Then pick where to maxx.";

/** Scrolls to the wallet box and puts the focus in it: the address field when there is one, else its first button. */
export function focusWallet(): void {
  const box = document.getElementById("wallet-h")?.closest(".wallet-win");
  if (!box) return;
  box.scrollIntoView({ block: "start" });
  const el = box.querySelector<HTMLElement>("input, button");
  el?.focus({ preventScroll: true });
}
