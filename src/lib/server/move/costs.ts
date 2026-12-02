// What a move costs: network fee, rent and swap loss, from the simulation and from market prices.
import type { MoveLeg, MovePlan } from '../../types';
import { getPricesUsd } from '../prices';
import { WSOL } from './resolve';
import { rawToNumber, LAMPORTS_PER_SOL } from './units';

/** Solana charges 5,000 lamports for each signature. A move has one signature per transaction. */
export const BASE_FEE_LAMPORTS = 5_000;

export interface CostInput {
  from: MoveLeg;
  to: MoveLeg;
  amountRaw: bigint;
  outExpectedRaw: bigint;
  swapped: boolean;
  feeLamports: number;                 // base fees plus priority fees of every transaction
  simulatedFeeLamports: number;        // the part of feeLamports paid by the transactions that were simulated
  observedSolChangeLamports: number | null;   // wallet's SOL change over the simulated transactions
  expectedNativeLamports: bigint;      // SOL the move itself sends out (negative) or brings in (positive)
  allSimulated: boolean;               // false when a later transaction could not be simulated yet
}

/**
 * Rent is what the wallet lost beyond the fee and the SOL the move itself sent.
 * Simulated balances already have the fee taken off. Accounts that close give rent back, so rent is never below 0.
 */
export function rentLamports(c: Pick<CostInput, 'simulatedFeeLamports' | 'observedSolChangeLamports' | 'expectedNativeLamports'>): number | null {
  if (c.observedSolChangeLamports === null) return null;
  const r = Number(c.expectedNativeLamports) - c.observedSolChangeLamports - c.simulatedFeeLamports;
  return Math.max(0, r);
}

export async function priceCosts(c: CostInput): Promise<{ costs: MovePlan['costs']; warnings: string[] }> {
  const warnings: string[] = [];
  const prices = await getPricesUsd([...new Set([c.from.mint, c.to.mint, WSOL])]);
  const sol = prices[WSOL]?.usd ?? null;
  const networkFeeSol = c.feeLamports / LAMPORTS_PER_SOL;
  const rent = rentLamports(c);
  const rentSol = rent === null ? 0 : rent / LAMPORTS_PER_SOL;
  if (rent === null || !c.allSimulated) {
    warnings.push('Rent for new accounts could not be measured for every step, so the wallet may need more SOL than shown.');
  }
  if (rentSol > 0) {
    warnings.push(`About ${rentSol.toFixed(6)} SOL is locked as rent in new accounts. It is not a fee: it stays with those accounts.`);
  }
  let swapLossUsd: number | null = 0;
  if (c.swapped) {
    const pin = prices[c.from.mint]?.usd;
    const pout = prices[c.to.mint]?.usd;
    swapLossUsd = pin !== undefined && pout !== undefined
      ? rawToNumber(c.amountRaw, c.from.decimals) * pin - rawToNumber(c.outExpectedRaw, c.to.decimals) * pout
      : null;
    if (swapLossUsd === null) warnings.push('A market price was missing, so the swap loss in USD is unknown.');
  }
  // Rent is left out of the total on purpose: it is held, not spent. The total is what breakEven pays back.
  // A swap that gives a little more than market value counts as no loss, so the total is never below the fee.
  if (swapLossUsd !== null && swapLossUsd < 0) {
    warnings.push(`At market prices the swap gives about $${(-swapLossUsd).toFixed(4)} more than it takes. The total counts the swap as costing nothing.`);
  }
  const totalUsd = sol === null || swapLossUsd === null ? null : networkFeeSol * sol + Math.max(0, swapLossUsd);
  if (sol === null) warnings.push('The SOL price was missing, so the total cost in USD is unknown.');
  return { costs: { networkFeeSol, rentSol, swapLossUsd, totalUsd }, warnings };
}

/** The native SOL a move sends out of the wallet or brings into it, before fees and rent. */
export function expectedNativeLamports(from: MoveLeg, to: MoveLeg, amountRaw: bigint, outExpectedRaw: bigint): bigint {
  let d = BigInt(0);
  if (from.protocol === 'wallet' && from.mint === WSOL) d -= amountRaw;
  if (to.protocol === 'wallet' && to.mint === WSOL) d += from.mint === WSOL ? amountRaw : outExpectedRaw;
  return d;
}
