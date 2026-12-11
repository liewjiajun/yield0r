// The move dialog's words that depend on where the money goes: the title, the destination's name, the "You get about" value and the caution lines. Pure, so tests can pin every sentence.
import type { Holding, MovePlan, MoveRequest } from "@/lib/types";
import { coins, pct } from "@/lib/client/format";
import type { Destination, MoveContext } from "@/lib/client/move";
import { lpFeeYield } from "@/components/rates/view";
import { poolName, venueCoin } from "@/lib/client/places";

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
  if (d.kind === "both" || d.kind === "wallet") return "your wallet";
  const v = d.venue;
  if (v.protocol === "lst") return v.name;
  return venueCoin(v).mint === h.token.mint || h.lp ? v.protocolName : v.name;
}

/** The holding as the title names it: "USDC", or "your SOL/USDC pool share". */
const titleHeld = (h: Holding) => (h.lp ? `your ${h.lp.a.symbol}/${h.lp.b.symbol} pool share` : h.token.symbol);

/** The place as the title names it: "vSOL staking", "Jupiter Lend" for the same coin, "USDC on Jupiter Lend" from a pool share. */
const titlePlace = (h: Holding, d: Destination) => (d.kind === "venue" && h.lp ? d.venue.name : destName(h, d));

/**
 * The dialog title, the same for every way into a move: "Maxx USDC to vSOL staking". No rates (the strip under
 * it has them) and no practice words (one line under it says that).
 */
export function moveTitle(ctx: MoveContext, sample = false): string {
  const end = sample ? " (sample)" : "";
  const h = ctx.holding;
  if (ctx.to.kind === "both" && h.lp) return `Take both coins out of the ${h.lp.a.symbol}/${h.lp.b.symbol} pool${end}`;
  if (ctx.to.kind === "wallet") {
    const from = h.protocol === "lst" ? `your staked ${h.token.symbol}` : `your ${h.token.symbol} from ${h.protocol === "kamino-lend" ? "Kamino Lend" : "Jupiter Lend"}`;
    return `Take ${from} out to your wallet${end}`;
  }
  return `Maxx ${titleHeld(h)} to ${titlePlace(h, ctx.to)}${end}`;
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
  if (ctx.to.kind === "wallet") return "It is in your wallet now and earns nothing there.";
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

export const STOPPED_WAITING = "yield0r stopped waiting after 90 seconds. The maxx may still land. Check Solscan and your balance before you try again.";
