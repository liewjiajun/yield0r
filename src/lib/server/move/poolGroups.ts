// The pool groups of a move: add liquidity (with its wrap and account opening) and remove liquidity.
import type { PublicKey, TransactionInstruction } from '@solana/web3.js';
import type { Group } from './pack';
import type { AddFit } from './poolMath';
import { both, closeWsol, isSol, openIxs, userAccounts, wrapFor } from './poolParts';
import { addLiquidityIx, removeLiquidityIx } from './raydium';
import type { Pool } from './raydiumPool';

const lookups = (pool: Pool) => (pool.lookupTable ? [pool.lookupTable] : []);

/**
 * Add liquidity. Opens the wallet's accounts it needs, wraps the SOL side from native SOL when the pool holds SOL,
 * adds, and closes the wrapped SOL account again so what the pool did not take comes back as plain SOL.
 * `a` and `b` are what the pool is expected to take.
 */
export function addGroup(wallet: PublicKey, pool: Pool, fit: AddFit): { group: Group; label: string; a: bigint; b: bigint; solUsed: bigint } {
  const maxA = fit.exactSide === 'a' ? fit.exact : fit.partnerMax;
  const maxB = fit.exactSide === 'b' ? fit.exact : fit.partnerMax;
  const ixs: TransactionInstruction[] = openIxs(wallet, [pool.a.mint, pool.b.mint, pool.lp.mint].filter((m) => !isSol(m)));
  const solSide = isSol(pool.a.mint) ? 'a' : isSol(pool.b.mint) ? 'b' : null;
  if (solSide) ixs.push(...wrapFor(wallet, solSide === 'a' ? maxA : maxB));
  ixs.push(addLiquidityIx(pool.keys, userAccounts(wallet, pool), { maxA, maxB, fixed: fit.exactSide, otherMin: fit.partnerMin }));
  if (solSide) ixs.push(closeWsol(wallet));
  const a = fit.exactSide === 'a' ? fit.exact : fit.partnerNeed;
  const b = fit.exactSide === 'b' ? fit.exact : fit.partnerNeed;
  return {
    group: { kind: 'deposit', ixs, lookupTables: lookups(pool) },
    label: `Add ${both(pool, a, b)} to the ${pool.name} pool on Raydium`,
    a, b, solUsed: solSide === 'a' ? a : solSide === 'b' ? b : BigInt(0),
  };
}

/**
 * Remove liquidity. Opens the wallet's accounts for both coins, removes, and when the pool holds SOL closes the
 * wrapped SOL account so the SOL arrives as plain SOL.
 */
export function removeGroup(wallet: PublicKey, pool: Pool, lp: bigint, minA: bigint, minB: bigint): { group: Group; label: string } {
  const ixs: TransactionInstruction[] = openIxs(wallet, [pool.a.mint, pool.b.mint]);
  ixs.push(removeLiquidityIx(pool.keys, userAccounts(wallet, pool), { lp, minA, minB }));
  if (isSol(pool.a.mint) || isSol(pool.b.mint)) ixs.push(closeWsol(wallet));
  return {
    group: { kind: 'withdraw', ixs, lookupTables: lookups(pool) },
    label: `Take ${both(pool, minA, minB)} out of the ${pool.name} pool on Raydium`,
  };
}
