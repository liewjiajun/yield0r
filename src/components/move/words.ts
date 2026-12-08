// The move dialog's words that depend on where the money goes: the title, the destination's name and
// rate, the "You get about" value and the caution lines. Pure, so tests can pin every sentence.
import type { Holding, MovePlan, MoveRequest } from "@/lib/types";
import { coins, pct } from "@/lib/client/format";
import type { Destination, MoveContext } from "@/lib/client/move";
import { lpFeeYield } from "@/components/rates/view";
import { poolName, venueCoin } from "@/lib/client/places";

/** The title of a move started from a suggestion. Unchanged since before "Where to?" existed. */
function suggestionTitle(ctx: MoveContext, verb: string): string {
  if (ctx.to.kind !== "venue") return verb;
  const v = ctx.to.venue;
  const end = v.protocol === "lst" ? v.receipt : v.deposit;
  const coin = end && end.symbol !== ctx.holding.token.symbol ? `${ctx.holding.token.symbol} to ${end.symbol}` : ctx.holding.token.symbol;
  const where = v.protocol === "lst" ? `${v.protocolName} staking` : v.protocolName;
  const earning = !ctx.holding.rateUnknown && ctx.holding.currentApy > 0;
  const staked = ctx.holding.protocol === "lst" ? "staked " : "";
  return earning && end
    ? `${verb} your ${staked}${ctx.holding.token.symbol} (${pct(ctx.holding.currentApy)}) to ${end.symbol} (${pct(v.rate.apy)})${v.protocol === "lst" ? "" : ` on ${v.protocolName}`}`
    : `${verb} ${coin} ${v.protocol === "lst" ? "with" : "into"} ${where}`;
}

/** The pool's fee yield as a yearly percent, or null when it cannot be worked out. */
export const poolYield = (d: Destination): number | null => (d.kind === "pool" ? (lpFeeYield(d.pool)?.pct ?? null) : null);

/** "your USDC (4.18%)", "your staked JitoSOL (4.49%)", "your SOL/USDC pool share". */
export function heldWords(h: Holding): string {
  if (h.lp) return `your ${h.lp.a.symbol}/${h.lp.b.symbol} pool share`;
  const staked = h.protocol === "lst" ? "staked " : "";
  const earning = !h.rateUnknown && h.currentApy > 0;
  return `your ${staked}${h.token.symbol}${earning ? ` (${pct(h.currentApy)})` : ""}`;
}

/** Where the money goes, as a name: "Jupiter Lend", "USDS on Jupiter Lend", "JitoSOL staking", "the SOL/USDC pool on Raydium". */
export function destName(h: Holding, d: Destination): string {
  if (d.kind === "pool") return `the ${poolName(d.pool)}`;
  if (d.kind === "both") return "your wallet";
  const v = d.venue;
  if (v.protocol === "lst") return v.name;
  return venueCoin(v).mint === h.token.mint || h.lp ? v.protocolName : v.name;
}

/** The destination's rate in brackets: "(6.12%)", "(fee yield 24.46%)", "(fee yield not reported)". Empty for the wallet. */
export function destRate(d: Destination): string {
  if (d.kind === "both") return "";
  if (d.kind === "pool") {
    const y = poolYield(d);
    return ` (fee yield ${y === null ? "not reported" : pct(y)})`;
  }
  return d.venue.rateUnknown ? " (rate not measured)" : ` (${pct(d.venue.rate.apy)})`;
}

/** The dialog title. A move from a suggestion keeps its old title word for word. */
export function moveTitle(ctx: MoveContext, sample = false): string {
  const verb = ctx.practice ? "Practice run: move" : "Move";
  const end = sample ? " (sample)" : "";
  if (ctx.suggestion) return `${suggestionTitle(ctx, verb)}${end}`;
  const h = ctx.holding;
  if (ctx.to.kind === "both" && h.lp) {
    return `${verb} ${heldWords(h)} to your wallet as ${h.lp.a.symbol} and ${h.lp.b.symbol}${end}`;
  }
  return `${verb} ${heldWords(h)} to ${destName(h, ctx.to)}${destRate(ctx.to)}${end}`;
}

/**
 * "You get about": into a pool, the two coins going in; out of a pool with both coins kept, the least of each.
 * Null means the plain amount and symbol of the plan.
 */
export function getAbout(plan: MovePlan, req: Pick<MoveRequest, "to" | "exitBoth"> | undefined): string | null {
  if (!plan.lp || !req) return null;
  const both = `${coins(plan.lp.a.amount, 6)} ${plan.lp.a.symbol} and ${coins(plan.lp.b.amount, 6)} ${plan.lp.b.symbol}`;
  if (req.exitBoth) return `at least ${both}`;
  if (req.to.protocol === "raydium-lp") return `${both} in the pool`;
  return null;
}

/** The always visible caution for a swap that moves the price by 1% or more, else null. */
export function impactLine(plan: MovePlan): string | null {
  const x = plan.swap?.priceImpactPct;
  if (typeof x !== "number" || !Number.isFinite(x) || x < 1) return null;
  return `This swap moves the price by ${pct(x)}. You get less than the market rate.`;
}

/** "Stays in your wallet: 0.0001 SOL." or null when nothing is left over. */
export function leftoverLine(plan: MovePlan): string | null {
  const left = (plan.leftover ?? []).filter((l) => Number(l.amount) > 0);
  if (left.length === 0) return null;
  return `Stays in your wallet: ${left.map((l) => `${coins(l.amount, 6)} ${l.symbol}`).join(" and ")}.`;
}

/** Where the money went, as the progress and done lines name it. A suggestion keeps the venue's row name. */
export function bodyWhere(ctx: MoveContext): string {
  if (ctx.to.kind === "venue") return ctx.to.venue.name;
  return destName(ctx.holding, ctx.to);
}

/** "1,725.45 USDS", or both coins when a pool share was taken out as two coins. */
export function gotLeast(plan: MovePlan, req: Pick<MoveRequest, "exitBoth">): string {
  if (req.exitBoth && plan.lp) return `${coins(plan.lp.a.amount)} ${plan.lp.a.symbol} and ${coins(plan.lp.b.amount)} ${plan.lp.b.symbol}`;
  return `${coins(plan.outAmountMin)} ${plan.outSymbol}`;
}

/** What the finished move earns now, against what it earned before when that is known. */
export function earnsLine(ctx: MoveContext): string {
  const h = ctx.holding;
  if (ctx.to.kind === "both") return "";
  if (ctx.to.kind === "pool") {
    const y = poolYield(ctx.to);
    return y === null ? "" : `The pool's fee yield was ${pct(y)} a year when you moved. It is not guaranteed.`;
  }
  const v = ctx.to.venue;
  if (v.rateUnknown) return "";
  const now = pct(v.rate.apy);
  if (h.lp || h.rateUnknown || h.currentApy <= 0) return `It now earns ${now} a year.`;
  return `It now earns ${now} a year instead of ${pct(h.currentApy)}.`;
}

/**
 * "Part 2 of 3 landed and the next did not. Your money is in your wallet as SOL and USDC. Nothing is lost."
 * Null when the plan does not say where the money waits, so the old two part sentence is used.
 */
export function partialHead(plan: MovePlan, landed: number): string | null {
  const where = plan.waitsAs?.[landed - 1];
  if (!where || landed < 1) return null;
  return `Part ${landed} of ${plan.transactions.length} landed and the next did not. Your money is ${where.replace(/\.$/, "")}. Nothing is lost.`;
}

export const STOPPED_WAITING = "yield0r stopped waiting after 90 seconds. The move may still land. Check Solscan and your balance before you try again.";
