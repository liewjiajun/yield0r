// The move flow as data: what the dialog shows at each moment, and how a request is built.
import type { Holding, MoveLeg, MovePlan, MoveRequest, Protocol, Suggestion, Venue } from "@/lib/types";

export interface MoveContext {
  holding: Holding;
  suggestion: Suggestion;
  venue: Venue;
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
  | { k: "rejected"; plan: MovePlan };

/** The leg a holding leaves from. */
export function fromLeg(h: Holding, venues: Map<string, Venue>): MoveLeg {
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

export function buildRequest(wallet: string, h: Holding, v: Venue, venues: Map<string, Venue>): MoveRequest {
  return { wallet, from: fromLeg(h, venues), to: toLeg(v), amount: "max", slippageBps: 50 };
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
