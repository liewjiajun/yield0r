// Pool sums for Raydium standard pools. Integers in the smallest unit; floats only for prices and USD.
import type { Pool } from './raydiumPool';
import { rawToNumber } from './units';

const BPS = BigInt(10_000);
const ZERO = BigInt(0);

/** How far the pool may sit from the market before an add is refused, in percent. Our choice, from the brief. */
export const MAX_PRICE_GAP_PCT = 1;
/** Room on the partner coin above what the pool ratio needs, in basis points (0.5%). */
export const PARTNER_ROOM_BPS = BigInt(50);
/** How far under the exact fit a resized swap is cut, in basis points (0.1%). */
export const RESIZE_SLACK_BPS = 10;
/** A plan into a pool must keep at least this share of the USD going in. */
export const MIN_VALUE_KEPT = 0.98;

export const ceilDiv = (a: bigint, b: bigint) => (a + b - BigInt(1)) / b;
export const lessBps = (x: bigint, bps: number) => (x * (BPS - BigInt(bps))) / BPS;
export const plusBps = (x: bigint, bps: bigint) => ceilDiv(x * (BPS + bps), BPS);

export type Side = 'a' | 'b';
export const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');
export const reserve = (p: Pool, s: Side) => (s === 'a' ? p.reserveA : p.reserveB);
export const coin = (p: Pool, s: Side) => (s === 'a' ? p.a : p.b);

/**
 * The percent gap between the pool's own price (coin B per coin A from its reserves) and the market's
 * (price of A over price of B). Null when a price is missing.
 */
export function priceGapPct(p: Pool, usdA: number | null | undefined, usdB: number | null | undefined): number | null {
  if (!usdA || !usdB || !(usdA > 0) || !(usdB > 0)) return null;
  const pool = rawToNumber(p.reserveB, p.b.decimals) / rawToNumber(p.reserveA, p.a.decimals);
  const market = usdA / usdB;
  if (!(pool > 0)) return null;
  return Math.abs(pool / market - 1) * 100;
}

/** Null when an add may go ahead at this gap, else the refusal sentence. */
export function priceCheck(p: Pool, usdA: number | null | undefined, usdB: number | null | undefined): string | null {
  const gap = priceGapPct(p, usdA, usdB);
  if (gap === null) return `A market price for ${p.a.symbol} or ${p.b.symbol} is missing, so yield0r cannot check this pool's price and will not add to it.`;
  if (gap > MAX_PRICE_GAP_PCT) {
    return `This pool's price is ${gap < 10 ? gap.toFixed(2) : gap.toFixed(0)}% away from the market price, so adding to it now would lose money.`;
  }
  return null;
}

/** How much of the other coin the pool takes alongside `exact` of one side, at its own ratio, rounded up. */
export function partnerNeeded(p: Pool, exactSide: Side, exact: bigint): bigint {
  return ceilDiv(exact * reserve(p, other(exactSide)), reserve(p, exactSide));
}

/** Pool shares minted for `exact` of one side: exact over that side's reserve, times the share supply. */
export function lpFor(p: Pool, exactSide: Side, exact: bigint): bigint {
  return (exact * p.lpSupply) / reserve(p, exactSide);
}

/** What `lp` shares take out of the pool, expected and least after slippage. */
export function removeOut(p: Pool, lp: bigint, slippageBps: number): { a: bigint; b: bigint; minA: bigint; minB: bigint } {
  const a = (lp * p.reserveA) / p.lpSupply;
  const b = (lp * p.reserveB) / p.lpSupply;
  return { a, b, minA: lessBps(a, slippageBps), minB: lessBps(b, slippageBps) };
}

export interface AddFit { exactSide: Side; exact: bigint; partnerMax: bigint; partnerNeed: bigint; partnerMin: bigint }

/**
 * One coin in hand from a swap (exact side, at its guaranteed least) and the rest of the source coin as partner.
 * Null when the partner needed at the pool ratio plus 0.5% does not fit in what is left.
 */
export function fitOneSide(p: Pool, exactSide: Side, exact: bigint, partnerLeft: bigint, slippageBps: number): AddFit | null {
  if (exact <= ZERO) return null;
  const partnerNeed = partnerNeeded(p, exactSide, exact);
  if (plusBps(partnerNeed, PARTNER_ROOM_BPS) > partnerLeft) return null;
  return { exactSide, exact, partnerMax: partnerLeft, partnerNeed, partnerMin: lessBps(partnerNeed, slippageBps) };
}

/**
 * The swap size to try again with when the first did not leave room: the swap gave `gotPerIn` of the swapped
 * coin per unit in, and the partner needed per unit of swapped coin is reserveSource / reserveSwapped.
 * Solves S + S x k x 1.005 = N for S, rounded down, where k is the partner needed per unit swapped.
 */
export function resizeSwap(total: bigint, swapIn: bigint, partnerNeedForSwap: bigint): bigint {
  // partnerNeedForSwap / swapIn = k. S = N / (1 + k x 1.005) = N x swapIn x BPS / (swapIn x BPS + need x (BPS + room))
  const den = swapIn * BPS + partnerNeedForSwap * (BPS + PARTNER_ROOM_BPS);
  // The sum above lands exactly on the limit, and a second quote is never quite in line with the first, so the
  // swap is cut by a further 0.1%. Seen on 8 Dec 2026: 0.05 SOL into the SOL/USDC pool was refused without it.
  return den > ZERO ? lessBps((total * swapIn * BPS) / den, RESIZE_SLACK_BPS) : ZERO;
}

/**
 * Two swapped coins: the exact side is the one whose least, at the pool ratio, needs no more of the other
 * than the other's least. Null when neither works (it cannot happen with positive reserves, but say so).
 */
export function fitTwoSides(p: Pool, minA: bigint, minB: bigint, slippageBps: number): AddFit | null {
  for (const s of ['a', 'b'] as Side[]) {
    const exact = s === 'a' ? minA : minB;
    const left = s === 'a' ? minB : minA;
    const need = partnerNeeded(p, s, exact);
    if (exact > ZERO && need <= left) return { exactSide: s, exact, partnerMax: left, partnerNeed: need, partnerMin: lessBps(need, slippageBps) };
  }
  return null;
}

/** USD of the whole pool, null when a price is missing. */
export function poolUsd(p: Pool, usdA: number | null | undefined, usdB: number | null | undefined): number | null {
  if (!usdA || !usdB) return null;
  return rawToNumber(p.reserveA, p.a.decimals) * usdA + rawToNumber(p.reserveB, p.b.decimals) * usdB;
}

/** USD of `lp` shares, priced through each side of the pool. */
export function shareUsd(p: Pool, lp: bigint, usdA: number | null | undefined, usdB: number | null | undefined): number | null {
  const all = poolUsd(p, usdA, usdB);
  if (all === null || p.lpSupply <= ZERO) return null;
  return all * (rawToNumber(lp, p.lp.decimals) / rawToNumber(p.lpSupply, p.lp.decimals));
}
