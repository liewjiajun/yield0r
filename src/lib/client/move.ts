// The move flow as data: what the dialog shows at each moment, and how a request is built.
import type { Holding, MoveLeg, MovePlan, MoveRequest, Protocol, Suggestion, Venue } from "@/lib/types";
import type { LpPool } from "@/lib/lp-types";
import { registryCoin } from "./coins";
import registry from "@/lib/registry.json";

const WSOL_MINT: string = registry.wsol;

/**
 * Where a move goes: a lending or staking venue, a liquidity pool that carries `move`, for a pool share
 * both of its coins back to the wallet with no swap, or, for a coin in lending or a staking coin, plain
 * coins in the wallet ("wallet": a lending coin taken out as it is, a staking coin swapped back to SOL).
 */
export type Destination = { kind: "venue"; venue: Venue } | { kind: "pool"; pool: LpPool } | { kind: "both" } | { kind: "wallet" };

export interface MoveContext {
  holding: Holding;
  to: Destination;
  /** Set when the move was started from a suggestion. Such a move looks exactly as it always has. */
  suggestion?: Suggestion;
  request: MoveRequest;
  /** True for a pasted address or a wallet that cannot sign: the plan is shown, never sent. */
  practice: boolean;
}

export type MovePhase =
  | { k: "planning" }
  | { k: "plan"; plan: MovePlan }
  | { k: "refresh"; plan: MovePlan }
  | { k: "requote"; plan: MovePlan; shownMin: string }
  | { k: "wallet"; plan: MovePlan }
  | { k: "sending"; plan: MovePlan; i: number; landed: number; sigs: string[] }
  | { k: "done"; plan: MovePlan; sigs: string[] }
  | { k: "partial"; plan: MovePlan; sigs: string[]; error: string }
  | { k: "failed"; plan: MovePlan | null; sigs: string[]; error: string }
  /** yield0r stopped waiting after 90 seconds. `landed` transactions confirmed; sigs[landed] may still land. */
  | { k: "timeout"; plan: MovePlan; sigs: string[]; landed: number }
  | { k: "rejected"; plan: MovePlan };

/** The venue a destination is, or undefined for a pool or for taking both coins out. */
export const venueOf = (d: Destination): Venue | undefined => (d.kind === "venue" ? d.venue : undefined);

/** The pool's LP coin symbol as requests name it: "SOL/USDC LP". */
export const lpSymbol = (p: Pick<LpPool, "tokenA" | "tokenB">): string => `${p.tokenA.symbol}/${p.tokenB.symbol} LP`;

/** The leg a holding leaves from. */
export function fromLeg(h: Holding, venues: Map<string, Venue>): MoveLeg {
  if (h.protocol === "raydium-lp" && h.lp) {
    return { protocol: "raydium-lp", mint: h.token.mint, decimals: h.token.decimals, symbol: h.token.symbol, pool: h.lp.pool };
  }
  const v = h.venueId ? venues.get(h.venueId) : undefined;
  return {
    protocol: h.protocol,
    mint: h.token.mint,
    decimals: h.token.decimals,
    symbol: h.token.symbol,
    kamino: v?.kamino,
  };
}

/** The leg a venue takes in. For liquid staking the destination is the staking coin itself. */
export function toLeg(v: Venue): MoveLeg {
  const protocol = (v.protocol === "watch" ? "wallet" : v.protocol) as Protocol;
  const coin = v.protocol === "lst" && v.receipt ? v.receipt : v.deposit;
  return { protocol, mint: coin.mint, decimals: coin.decimals, symbol: coin.symbol, kamino: v.kamino };
}

/** The leg a pool takes in: its LP coin. Only a pool that carries `move` can be one. */
export function poolLeg(p: LpPool): MoveLeg {
  if (!p.move) throw new Error(`yield0r cannot move coins into the ${p.tokenA.symbol}/${p.tokenB.symbol} pool.`);
  return { protocol: "raydium-lp", mint: p.move.lpMint, decimals: p.move.lpDecimals, symbol: lpSymbol(p), pool: p.address };
}

/**
 * The plain wallet coin a holding goes back to: the same coin out of Jupiter Lend or Kamino Lend, SOL for a
 * staking coin. Null for a plain wallet coin and for a pool share (that one has "Take both coins out").
 */
export function walletCoin(h: Holding): { mint: string; decimals: number; symbol: string } | null {
  if (h.lp || h.protocol === "raydium-lp") return null;
  if (h.protocol === "jupiter-lend" || h.protocol === "kamino-lend") return { mint: h.token.mint, decimals: h.token.decimals, symbol: h.token.symbol };
  const sol = registryCoin(WSOL_MINT);
  if (h.protocol === "lst" && sol && h.token.mint !== sol.mint) return { mint: sol.mint, decimals: sol.decimals, symbol: sol.symbol };
  return null;
}

/** The request for a move. Throws a plain sentence when the destination cannot take this holding. */
export function buildRequest(wallet: string, h: Holding, to: Destination | Venue, venues: Map<string, Venue>): MoveRequest {
  const d: Destination = "kind" in to ? to : { kind: "venue", venue: to };
  const base = { wallet, from: fromLeg(h, venues), amount: "max", slippageBps: 50 };
  if (d.kind === "venue") return { ...base, to: toLeg(d.venue) };
  if (d.kind === "pool") return { ...base, to: poolLeg(d.pool) };
  if (d.kind === "wallet") {
    const coin = walletCoin(h);
    if (!coin) throw new Error(`${h.token.symbol} is already in your wallet as a plain coin.`);
    return { ...base, to: { protocol: "wallet", mint: coin.mint, decimals: coin.decimals, symbol: coin.symbol } };
  }
  if (!h.lp) throw new Error("Only a pool share can be taken out as two coins.");
  const a = registryCoin(h.lp.a.mint);
  if (!a) throw new Error(`yield0r does not know the coin ${h.lp.a.symbol}, so it cannot take it out.`);
  return { ...base, to: { protocol: "wallet", mint: a.mint, decimals: a.decimals, symbol: h.lp.a.symbol }, exitBoth: true };
}

/** The same move for another amount, in whole coins or "max". */
export function withAmount(ctx: MoveContext, amount: string): MoveContext {
  return { ...ctx, request: { ...ctx.request, amount } };
}

/** The fresh minimum out is more than 0.1% below the one the user saw. */
export function minDropped(shownMin: string, freshMin: string): boolean {
  const a = Number(shownMin);
  const b = Number(freshMin);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0) return false;
  return b < a * 0.999;
}

/** Progress bar stages: the wallet approval, then sent and landed for each transaction. */
export function stageCount(plan: MovePlan | null): number {
  return 1 + 2 * Math.max(1, plan?.transactions.length ?? 1);
}

export function stagesDone(p: MovePhase): number {
  switch (p.k) {
    case "sending":
      return 1 + p.landed * 2 + (p.i >= p.landed ? 1 : 0);
    case "done":
      return stageCount(p.plan);
    case "partial":
      return 1 + p.sigs.length * 2;
    case "timeout":
      return 2 + p.landed * 2;
    default:
      return 0;
  }
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
