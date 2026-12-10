// Pure helpers for pool rows: the fee window sentence in their Details and reading /api/lps.
// Nothing here fetches, guesses or fills a gap. A value the source did not give stays missing,
// and missing is never shown as zero.
import type { LpPool, LpResponse } from "@/lib/lp-types";
import { lpFeeYield, lpFeeYield7d } from "@/lib/lp-yield";
import { pct } from "@/lib/client/format";

/** The Details sentence that names the window, and the 7 day figure when the headline is 24 hours. */
export function feeWindowLine(p: Pick<LpPool, "fee24hUsd" | "fee7dUsd" | "tvlUsd">): string {
  const fy = lpFeeYield(p);
  if (fy === null) return "Fee yield: not reported, because the source gave no fee figure or no pool size.";
  const head = `Fee yield from the last ${fy.window === "7d" ? "7 days" : "24 hours"} of fees over pool size, as a yearly rate.`;
  const week = fy.window === "24h" ? lpFeeYield7d(p) : null;
  return week === null ? head : `${head} Over the last 7 days it was ${pct(week)}.`;
}

const KINDS: ReadonlySet<string> = new Set(["full", "concentrated", "other"]);
const str = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
const coin = (x: unknown) => {
  const c = x as { mint?: unknown; symbol?: unknown } | null;
  return !!c && str(c.mint) && str(c.symbol);
};

/** A row the page can draw without guessing: an address, two named coins, a known design, a source and a time. */
export function readablePool(x: unknown): x is LpPool {
  const p = x as Partial<Record<keyof LpPool, unknown>> | null;
  return (
    !!p && str(p.address) && str(p.dex) && coin(p.tokenA) && coin(p.tokenB) && str(p.kind) && KINDS.has(p.kind) && str(p.source) &&
    str(p.at) && Number.isFinite(Date.parse(p.at))
  );
}

/**
 * The response as the page can use it, or a plain sentence saying why not. A pool row that cannot be
 * read is left out and a note says how many, so a half empty row never looks like real figures.
 */
export function readResponse(data: unknown): { ok: true; data: LpResponse } | { ok: false; error: string } {
  const d = data as { at?: unknown; pools?: unknown; warnings?: unknown } | null;
  if (!d || typeof d.at !== "string" || !Array.isArray(d.pools) || !Array.isArray(d.warnings)) {
    return { ok: false, error: "The pool list came back in a shape this page cannot read." };
  }
  const pools = d.pools.filter(readablePool);
  const warnings = d.warnings.filter((w): w is string => typeof w === "string");
  const dropped = d.pools.length - pools.length;
  if (dropped > 0) {
    warnings.push(`${dropped} ${dropped === 1 ? "pool was" : "pools were"} left out because the data for ${dropped === 1 ? "it" : "them"} was incomplete.`);
  }
  return { ok: true, data: { at: d.at, pools, warnings } };
}
