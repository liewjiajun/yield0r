// Raydium standard AMM v4 pools: the add and remove liquidity instructions, built by hand.
//
// Source, read on 8 Dec 2026: raydium-sdk-V2 master,
//   src/raydium/liquidity/layout.ts        addLiquidityLayout, removeLiquidityLayout
//   src/raydium/liquidity/instruction.ts   makeAddLiquidityInstruction, removeLiquidityInstruction
//   src/common/pubKey.ts                   accountMeta: writable unless it says isWritable false
// Only the version 4 account lists are built. A pool whose pooltype holds "StablePool" takes a model data
// account in a different place, so it is refused before we get here (see raydiumPool.ts).
// Pool account fields come from GET https://api-v3.raydium.io/pools/key/ids (test/fixtures/raydium-pool-keys.json).
import { Buffer } from 'node:buffer';
import { PublicKey, TransactionInstruction, type AccountMeta } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { RAYDIUM_AMM_V4 } from '../lp-fees';

export { RAYDIUM_AMM_V4 };

/** Instruction tags and data sizes, from addLiquidityLayout and removeLiquidityLayout (u8 tag then u64 fields). */
export const ADD_TAG = 3;
export const ADD_BYTES = 33;          // u8 + 4 x u64
export const REMOVE_TAG = 4;
export const REMOVE_BYTES = 25;       // u8 + 3 x u64

/** Where the user's accounts sit in each instruction, from the account lists below. */
export const ADD_SLOTS = { lpMint: 5, userA: 9, userB: 10, userLp: 11, owner: 12, count: 14 } as const;
export const REMOVE_SLOTS = { lpMint: 5, userLp: 15, userA: 16, userB: 17, owner: 18, count: 22 } as const;

/** The pool accounts Raydium's key API returns, as far as these instructions use them. */
export interface PoolKeys {
  programId: string;
  id: string;
  mintA: { address: string; programId: string; decimals: number; symbol: string };
  mintB: { address: string; programId: string; decimals: number; symbol: string };
  mintLp: { address: string; decimals: number };
  vault: { A: string; B: string };
  authority: string;
  openOrders: string;
  targetOrders: string;
  marketProgramId: string;
  marketId: string;
  marketAuthority: string;
  marketBaseVault: string;
  marketQuoteVault: string;
  marketBids: string;
  marketAsks: string;
  marketEventQueue: string;
}

export interface UserAccounts { a: PublicKey; b: PublicKey; lp: PublicKey; owner: PublicKey }

const pk = (s: string) => new PublicKey(s);
const w = (pubkey: PublicKey): AccountMeta => ({ pubkey, isSigner: false, isWritable: true });
const r = (pubkey: PublicKey): AccountMeta => ({ pubkey, isSigner: false, isWritable: false });

function u64s(tag: number, values: bigint[]): Buffer {
  const data = Buffer.alloc(1 + 8 * values.length);
  data.writeUInt8(tag, 0);
  values.forEach((v, i) => data.writeBigUInt64LE(v, 1 + 8 * i));
  return data;
}

export interface AddParams {
  maxA: bigint;                 // baseAmountIn: the most of coin A the pool may take
  maxB: bigint;                 // quoteAmountIn: the most of coin B
  fixed: 'a' | 'b';             // the side taken exactly; the SDK writes 0 for base (A) and 1 for quote (B)
  otherMin: bigint;             // otherAmountMin: the least of the other side the pool must take
}

/** Add liquidity. Data: u8 3, u64 maxA, u64 maxB, u64 fixed side, u64 least of the other side. */
export function addLiquidityIx(keys: PoolKeys, user: UserAccounts, p: AddParams): TransactionInstruction {
  const data = u64s(ADD_TAG, [p.maxA, p.maxB, p.fixed === 'a' ? BigInt(0) : BigInt(1), p.otherMin]);
  return new TransactionInstruction({
    programId: pk(keys.programId),
    keys: [
      r(TOKEN_PROGRAM_ID),
      w(pk(keys.id)),
      r(pk(keys.authority)),
      r(pk(keys.openOrders)),
      w(pk(keys.targetOrders)),
      w(pk(keys.mintLp.address)),
      w(pk(keys.vault.A)),
      w(pk(keys.vault.B)),
      r(pk(keys.marketId)),
      w(user.a),
      w(user.b),
      w(user.lp),
      { pubkey: user.owner, isSigner: true, isWritable: false },
      r(pk(keys.marketEventQueue)),
    ],
    data,
  });
}

export interface RemoveParams { lp: bigint; minA: bigint; minB: bigint }

/** Remove liquidity. Data: u8 4, u64 LP amount, u64 least of coin A, u64 least of coin B. */
export function removeLiquidityIx(keys: PoolKeys, user: UserAccounts, p: RemoveParams): TransactionInstruction {
  const data = u64s(REMOVE_TAG, [p.lp, p.minA, p.minB]);
  return new TransactionInstruction({
    programId: pk(keys.programId),
    keys: [
      r(TOKEN_PROGRAM_ID),
      w(pk(keys.id)),
      r(pk(keys.authority)),
      w(pk(keys.openOrders)),
      w(pk(keys.targetOrders)),
      w(pk(keys.mintLp.address)),
      w(pk(keys.vault.A)),
      w(pk(keys.vault.B)),
      w(pk(keys.id)),             // version 4 names the pool id twice more where version 5 has its model data
      w(pk(keys.id)),
      r(pk(keys.marketProgramId)),
      w(pk(keys.marketId)),
      w(pk(keys.marketBaseVault)),
      w(pk(keys.marketQuoteVault)),
      r(pk(keys.marketAuthority)),
      w(user.lp),
      w(user.a),
      w(user.b),
      { pubkey: user.owner, isSigner: true, isWritable: false },
      w(pk(keys.marketEventQueue)),
      w(pk(keys.marketBids)),
      w(pk(keys.marketAsks)),
    ],
    data,
  });
}
