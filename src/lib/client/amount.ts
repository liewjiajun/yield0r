// How much of a holding a move takes. Every sum is a BigInt on a decimal string, never a float.
import type { Holding } from "@/lib/types";

/** What stays in a wallet's SOL to pay fees. The server keeps the same amount (SOL_KEEP_LAMPORTS). */
export const SOL_KEEP = "0.02";

const NATIVE_SOL = "So11111111111111111111111111111111111111112";
const ZERO = BigInt(0);

/** "1250.5" with 6 decimals to BigInt(1250500000). Null when not a plain number or when it has more decimals than the coin. */
export function toRaw(whole: string, decimals: number): bigint | null {
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(whole)) return null;
  const [i = "", f = ""] = whole.split(".");
  if (f.length > decimals) return null;
  return BigInt((i || "0") + f.padEnd(decimals, "0"));
}

/** BigInt(1250500000) with 6 decimals to "1250.5". Never uses exponent notation. */
export function toWhole(raw: bigint, decimals: number): string {
  const s = raw.toString().padStart(decimals + 1, "0");
  const i = s.slice(0, s.length - decimals);
  const f = decimals > 0 ? s.slice(s.length - decimals).replace(/0+$/, "") : "";
  return i + (f ? `.${f}` : "");
}

/** "28519.42" to "28,519.42", every decimal kept, so the sentence shows the exact amount. */
export function grouped(whole: string): string {
  const [i, f] = whole.split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (f ? `.${f}` : "");
}

/** SOL held in the wallet itself, which must keep 0.02 SOL for fees. */
export const isWalletSol = (h: Holding): boolean => h.protocol === "wallet" && h.token.mint === NATIVE_SOL;

/** The holding's amount in the smallest unit, cut to the coin's decimals. Null when it is not a number. */
function heldRaw(h: Holding): bigint | null {
  const d = h.token.decimals;
  const [i = "", f = ""] = h.amount.trim().split(".");
  return toRaw(f ? `${i}.${f.slice(0, d)}` : i, d);
}

function maxRaw(h: Holding): bigint | null {
  const held = heldRaw(h);
  if (held === null) return null;
  if (!isWalletSol(h)) return held;
  const keep = toRaw(SOL_KEEP, h.token.decimals) ?? ZERO;
  return held > keep ? held - keep : ZERO;
}

/** The most that can move, in whole coins: the holding, less 0.02 SOL for wallet SOL, never below 0. Empty when unknown. */
export function maxAmount(h: Holding): string {
  const m = maxRaw(h);
  return m === null ? "" : toWhole(m, h.token.decimals);
}

/** Half of the most that can move, cut (never rounded up) to the coin's decimals. Empty when unknown. */
export function halfAmount(h: Holding): string {
  const m = maxRaw(h);
  return m === null ? "" : toWhole(m / BigInt(2), h.token.decimals);
}

/** Where the holding sits, for "You have 5 USDC in Jupiter Lend." */
function placeName(h: Holding): string {
  if (h.protocol === "jupiter-lend") return "Jupiter Lend";
  if (h.protocol === "kamino-lend") return "Kamino Lend";
  if (h.protocol === "raydium-lp") return `a ${h.lp?.dex ?? "Raydium"} pool`;
  return "your wallet";
}

export type Parsed = { ok: true; amount: string } | { ok: false; error: string };

/**
 * What the user typed, checked. Spaces and commas are dropped. The whole holding comes back as "max",
 * so a full move keeps the engine's exact path. Each error is one plain sentence.
 */
export function parseAmount(text: string, h: Holding): Parsed {
  const s = text.replace(/[\s,]/g, "");
  const sym = h.token.symbol;
  const d = h.token.decimals;
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return { ok: false, error: "Type an amount, for example 5." };
  const frac = s.split(".")[1] ?? "";
  if (frac.length > d) return { ok: false, error: d === 0 ? `${sym} has no decimal places.` : `${sym} has ${d} decimal place${d === 1 ? "" : "s"}.` };
  const raw = toRaw(s, d);
  if (raw === null || raw <= ZERO) return { ok: false, error: "The amount must be above zero." };
  const max = maxRaw(h);
  if (max === null) return { ok: false, error: `yield0r does not know how much ${sym} you have.` };
  if (raw > max) {
    const m = grouped(toWhole(max, d));
    if (isWalletSol(h)) return { ok: false, error: `Only ${m} ${sym} can move. ${SOL_KEEP} SOL stays behind to pay fees.` };
    return { ok: false, error: `You have ${m} ${sym} in ${placeName(h)}.` };
  }
  if (raw === max) return { ok: true, amount: "max" };
  return { ok: true, amount: toWhole(raw, d) };
}

/** The same amount, whichever way it is written: "max" and the holding's max are one amount. */
export function sameAmount(a: string, b: string, h: Holding): boolean {
  const norm = (x: string) => (x === "max" ? maxAmount(h) : x);
  const ra = toRaw(norm(a), h.token.decimals);
  const rb = toRaw(norm(b), h.token.decimals);
  return ra !== null && rb !== null && ra === rb;
}
