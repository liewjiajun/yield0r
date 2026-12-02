// Choosing the compute unit price and the unit limit for each transaction.
import type { Connection, TransactionInstruction } from '@solana/web3.js';
import { withBackoff } from '../rpc';
import { MAX_UNITS, priorityFeeLamports } from './ix';
import { requestedBudget, writableKeys } from './pack';
import { BASE_FEE_LAMPORTS } from './costs';

/**
 * Price in micro lamports per unit: the higher of what the protocol APIs asked for and the
 * 75th percentile of what recent blocks paid to write the same accounts. When that percentile is 0
 * (most recent blocks had room), the median of the recent fees above 0, so the move still lands promptly.
 * 0 when nothing is known.
 */
export async function choosePrice(conn: Connection, ixs: TransactionInstruction[]): Promise<bigint> {
  const asked = requestedBudget(ixs).prices.reduce((m, p) => (p > m ? p : m), BigInt(0));
  let recent = BigInt(0);
  try {
    const list = await withBackoff(() => conn.getRecentPrioritizationFees({ lockedWritableAccounts: writableKeys(ixs).slice(0, 128) }));
    const fees = list.map((f) => f.prioritizationFee).sort((a, b) => a - b);
    if (fees.length > 0) recent = BigInt(Math.ceil(fees[Math.floor(fees.length * 0.75)]));
    const paid = fees.filter((f) => f > 0);
    if (recent === BigInt(0) && paid.length > 0) recent = BigInt(Math.ceil(paid[Math.floor(paid.length / 2)]));
  } catch {
    // keep what the APIs asked for
  }
  const best = asked > recent ? asked : recent;
  return best > MAX_PRICE ? MAX_PRICE : best;
}

/**
 * Our ceiling on the unit price, so one busy account cannot make a move expensive:
 * 50,000 micro lamports per unit is 0.0125 SOL for 250,000 units. It is our choice, not a network rule.
 */
export const MAX_PRICE = BigInt(50_000);

/**
 * A limit with room above what the simulation used: half again plus 20,000.
 * The room has to be wide. On 3 Dec 2026 one unchanged Jupiter Lend withdrawal used about 41,100 units
 * in one test run and between 45,600 and 60,700 in the next eight. The old room of 20% made that plan
 * fail. Why the cost swings was not looked into.
 */
export function tightLimit(unitsConsumed: number): number {
  return Math.min(MAX_UNITS, Math.ceil(unitsConsumed * 1.5) + 20_000);
}

/** Base fee for one signature plus the priority fee for the limit set. */
export function txFeeLamports(limit: number, microLamports: bigint): number {
  return BASE_FEE_LAMPORTS + priorityFeeLamports(limit, microLamports);
}
