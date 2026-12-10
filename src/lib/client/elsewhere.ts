// Where a row of All rates that yield0r cannot maxx into sends the user instead: the pool's own page on
// its exchange, the protocol's app, or a Jupiter swap from SOL into a staking coin. One rule per kind of
// row, written here once. Every link target below was opened in a browser on 10 Dec 2026 and showed the
// right pool or app. A URL is only ever built from an address or mint our own API gave, and every URL
// passes safeUrl. When no safe link can be made the row gets none, never a broken one.
import registry from "@/lib/registry.json";
import type { Venue } from "@/lib/types";
import type { LpPool } from "@/lib/lp-types";
import { safeUrl } from "@/components/pools/credits";
import type { RateRow } from "@/components/rates/rows";
import { rowMovable } from "@/components/rates/view";
import { ELSEWHERE_TIP } from "./tips";

export interface Elsewhere {
  /** "Go to Orca": the words on the link. */
  label: string;
  url: string;
  /** The tooltip next to the link: what the user must do on that site. */
  tip: string;
}

/** A Solana address or mint: base58, 32 to 44 characters. Anything else is never put in a URL. */
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const isAddress = (s: string | null | undefined): s is string => typeof s === "string" && ADDRESS.test(s);

/** Wrapped SOL, from the shared registry. */
export const WSOL: string = registry.wsol;

/** The exchange's own pool page, by the dex name and kind the pool carries. Null when it has none we checked. */
export function poolPage(p: Pick<LpPool, "dex" | "kind" | "address">): { place: string; url: string } | null {
  if (!isAddress(p.address)) return null;
  const a = p.address;
  if (p.dex === "Orca" && p.kind === "concentrated") return { place: "Orca", url: `https://www.orca.so/pools/${a}` };
  if (p.dex === "Raydium CLMM") return { place: "Raydium", url: `https://raydium.io/clmm/create-position/?pool_id=${a}` };
  if (p.dex === "Meteora" && p.kind === "concentrated") return { place: "Meteora", url: `https://app.meteora.ag/dlmm/${a}` };
  if (p.dex === "Meteora" && p.kind === "other") return { place: "Meteora", url: `https://app.meteora.ag/pools/${a}` };
  if (p.dex === "PancakeSwap v3") return { place: "PancakeSwap", url: `https://pancakeswap.finance/liquidity/pool/sol/${a}` };
  return null;
}

/** The pool's GeckoTerminal page, only when its source link is exactly that page for this pool's own address. */
function geckoPage(p: Pick<LpPool, "address" | "sourceUrl">): string | null {
  const u = safeUrl(p.sourceUrl);
  if (!u || !isAddress(p.address)) return null;
  const { hostname, pathname, search, hash } = new URL(u);
  return hostname === "www.geckoterminal.com" && pathname === `/solana/pools/${p.address}` && !search && !hash ? u : null;
}

function forPool(p: LpPool): Elsewhere | null {
  const own = poolPage(p);
  const ownUrl = own ? safeUrl(own.url) : null;
  if (own && ownUrl) return { label: `Go to ${own.place}`, url: ownUrl, tip: ELSEWHERE_TIP.pool(own.place) };
  const gecko = geckoPage(p);
  return gecko ? { label: "Go to GeckoTerminal", url: gecko, tip: ELSEWHERE_TIP.gecko(p.dex) } : null;
}

/**
 * Staking coins Jupiter's swap page did not name on 10 Dec 2026 (it showed only a shortened address), by
 * mint from the registry: MXSOL. Such a coin links to its issuer's site instead.
 */
export const JUPITER_UNNAMED = new Set<string>(["7cBuurYDdaqxnem7KyMTci6SWhjJKroZ6NUjqH2ewEPB"]);

/**
 * A Jupiter swap from SOL into a staking coin. Checked 10 Dec 2026 for PSOL, hyloSOL, bonkSOL, JSOL, BGSOL,
 * gtSOL and stSOL: the page shows SOL to sell and the coin, by symbol, to buy.
 */
export function jupiterSwap(mint: string): string | null {
  if (!isAddress(mint) || !isAddress(WSOL) || JUPITER_UNNAMED.has(mint)) return null;
  return safeUrl(`https://jup.ag/swap?sell=${WSOL}&buy=${mint}`);
}

function forVenue(v: Venue): Elsewhere | null {
  if (v.protocol === "lst" && v.receipt) {
    const swap = jupiterSwap(v.receipt.mint);
    if (swap) return { label: "Go to Jupiter", url: swap, tip: ELSEWHERE_TIP.coin(v.receipt.symbol) };
  }
  const url = safeUrl(v.url);
  if (!url) return null;
  if (new URL(url).hostname === "defillama.com") return { label: "Go to DefiLlama", url, tip: ELSEWHERE_TIP.llama(v.protocolName) };
  return { label: `Go to ${v.protocolName}`, url, tip: ELSEWHERE_TIP.venue(v.protocolName) };
}

/** Where to send the user for a row yield0r cannot maxx into. Null for a row it can, and for a row with no safe link. */
export function elsewhere(r: RateRow): Elsewhere | null {
  if (rowMovable(r)) return null;
  return r.kind === "lp" ? forPool(r.p) : forVenue(r.v);
}
