// Pieces shared by moves into and out of a Raydium pool.
import { PublicKey, type TransactionInstruction } from '@solana/web3.js';
import {
  NATIVE_MINT, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import type { LpSide } from '../../types';
import type { BuildInput, Built } from './build';
import { getQuote, getSwapIxs, routeLabels, type Quote } from './jupiterSwap';
import type { Group } from './pack';
import type { Pool } from './raydiumPool';
import type { UserAccounts } from './raydium';
import { pretty, toWhole } from './units';
import { unwrapIx, wrapIxs } from './wsol';

export interface Swapped {
  group: Group;
  label: string;
  quote: Quote;
  inRaw: bigint;
  outRaw: bigint;                // expected
  minRaw: bigint;                // guaranteed least, Jupiter's otherAmountThreshold
}

export interface CoinRef { mint: string; symbol: string; decimals: number }
export interface CoinAmt extends CoinRef { raw: bigint }

/** What a pool move adds to a plan. */
export interface PoolExtras {
  lp: { pool: string; a: LpSide; b: LpSide; shareUsd: number | null };
  leftover: CoinAmt[];           // expected to stay in the wallet unused
  inUsd: number | null;          // what leaves the source, at market prices
  outUsd: number | null;         // what arrives, at market prices (pool shares through each side of the pool)
  leftUsd: number | null;        // the leftover, at market prices
}

export const amt = (c: CoinRef, raw: bigint): CoinAmt => ({ mint: c.mint, symbol: c.symbol, decimals: c.decimals, raw });
export const side = (c: CoinAmt): LpSide => ({ mint: c.mint, symbol: c.symbol, amount: toWhole(c.raw, c.decimals) });

/** "at least 0.0826 SOL and 5 USDC", leaving out coins at 0. */
export function atLeast(coins: CoinAmt[]): string {
  const parts = coins.filter((c) => c.raw > BigInt(0)).map((c) => `${pretty(toWhole(c.raw, c.decimals))} ${c.symbol}`);
  return parts.length === 0 ? 'nothing' : `at least ${parts.join(' and ')}`;
}

/** Quote one Jupiter swap and build its group. */
export async function jupSwap(inp: BuildInput, from: CoinRef, to: CoinRef, amountRaw: bigint): Promise<Swapped> {
  const quote = await getQuote(from.mint, to.mint, amountRaw, inp.slippageBps, inp.maxAccounts, inp.excludeDexes);
  return swapFromQuote(inp, quote, from, to);
}

export async function swapFromQuote(inp: BuildInput, quote: Quote, from: CoinRef, to: CoinRef): Promise<Swapped> {
  const s = await getSwapIxs(quote, inp.wallet.toBase58());
  const inRaw = BigInt(quote.inAmount);
  const minRaw = BigInt(quote.otherAmountThreshold);
  return {
    group: { kind: 'swap', ixs: [...s.computeBudget, ...s.main], lookupTables: s.lookupTables },
    label: `Swap ${pretty(toWhole(inRaw, from.decimals))} ${from.symbol} for at least ${pretty(toWhole(minRaw, to.decimals))} ${to.symbol} through Jupiter`,
    quote, inRaw, outRaw: BigInt(quote.outAmount), minRaw,
  };
}

/** The plan's swap summary over one or more swaps: the worst price impact and every route used. */
export function swapSummary(swaps: Swapped[]): Built['swap'] {
  if (swaps.length === 0) return null;
  const route: string[] = [];
  for (const s of swaps) for (const l of routeLabels(s.quote)) if (!route.includes(l)) route.push(l);
  return {
    priceImpactPct: Math.max(...swaps.map((s) => Number(s.quote.priceImpactPct) * 100)),
    slippageBps: swaps[0].quote.slippageBps,
    route,
  };
}

/** The wallet's own standard token accounts for the pool's two coins and its share coin. Admission made them all classic tokens. */
export function userAccounts(wallet: PublicKey, pool: Pool): UserAccounts {
  const ata = (mint: string) => getAssociatedTokenAddressSync(new PublicKey(mint), wallet, false, TOKEN_PROGRAM_ID);
  return { a: ata(pool.a.mint), b: ata(pool.b.mint), lp: ata(pool.lp.mint), owner: wallet };
}

/** Open the wallet's accounts for these mints if they are missing. Ones that exist are dropped before packing. */
export function openIxs(wallet: PublicKey, mints: string[]): TransactionInstruction[] {
  return mints.map((m) => {
    const mint = new PublicKey(m);
    return createAssociatedTokenAccountIdempotentInstruction(wallet, getAssociatedTokenAddressSync(mint, wallet), wallet, mint);
  });
}

export const isSol = (mint: string) => mint === NATIVE_MINT.toBase58();

/** Wrap native SOL for a pool instruction, and the matching close when the move should unwrap at the end. */
export function wrapFor(wallet: PublicKey, lamports: bigint): TransactionInstruction[] {
  return wrapIxs(wallet, lamports);
}
export const closeWsol = unwrapIx;

/** "0.0166 SOL and 1 USDC" in pool order. */
export function both(pool: Pool, a: bigint, b: bigint): string {
  return `${pretty(toWhole(a, pool.a.decimals))} ${pool.a.symbol} and ${pretty(toWhole(b, pool.b.decimals))} ${pool.b.symbol}`;
}
