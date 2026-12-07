// Data credits for the pool page, taken from the sources the pools name. A credit is shown only when
// a loaded pool or price model names that source. The two labels match CG_ATTRIBUTION and
// GT_ATTRIBUTION on the server, which the browser cannot import.
import type { Attribution } from "@/lib/types";
import type { LpResponse } from "@/lib/lp-types";

export const GT_CREDIT: Attribution = { label: "On-chain data powered by GeckoTerminal", url: "https://www.geckoterminal.com" };
export const CG_CREDIT: Attribution = { label: "Price data provided by CoinGecko", url: "https://www.coingecko.com/en/api" };

/** An https address, or null. Nothing else is ever turned into a link. */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function hostOf(url: string | null | undefined): string | null {
  const s = safeUrl(url);
  return s ? new URL(s).hostname.replace(/^www\./, "") : null;
}

const isGt = (text: string, url: string | null) => /geckoterminal/i.test(text) || /(^|\.)geckoterminal\.com$/i.test(hostOf(url) ?? "");
const isCg = (text: string, url: string | null) => /coingecko/i.test(text) || /(^|\.)coingecko\.com$/i.test(hostOf(url) ?? "");

/** One credit per source named in the response, GeckoTerminal and CoinGecko first. */
export function poolCredits(data: LpResponse): Attribution[] {
  let gt = false;
  let cg = false;
  const other = new Map<string, Attribution>();
  const see = (text: string, url: string | null) => {
    const g = isGt(text, url);
    const c = isCg(text, url);
    gt ||= g;
    cg ||= c;
    const link = safeUrl(url);
    if (!g && !c && text.trim() && link) {
      const label = `Pool data from ${text.trim()}`;
      if (!other.has(label)) other.set(label, { label, url: new URL(link).origin });
    }
  };
  for (const p of data.pools) {
    see(p.source, p.sourceUrl);
    if (p.comparison) see(p.comparison.source, null);
  }
  return [...(gt ? [GT_CREDIT] : []), ...(cg ? [CG_CREDIT] : []), ...other.values()];
}
