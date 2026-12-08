// A Raydium standard AMM v4 pool: fetched from Raydium's API, checked against the chain, and admitted or refused.
// Endpoints, checked on 8 Dec 2026 (samples in test/fixtures/raydium-pool-keys.json and raydium-pool-info.json):
//   GET https://api-v3.raydium.io/pools/key/ids?ids=<pool>    the accounts the instructions need
//   GET https://api-v3.raydium.io/pools/info/ids?ids=<pool>   type, programId, pooltype, mintAmountA/B, lpAmount
import { PublicKey, type Connection } from '@solana/web3.js';
import { AccountLayout, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { withBackoff } from '../rpc';
import { regToken } from '../prices';
import { callJson, PlainError } from './http';
import { RAYDIUM_AMM_V4, type PoolKeys } from './raydium';
import { toRaw } from './units';

export const RAYDIUM_API = 'https://api-v3.raydium.io';

export interface PoolInfo {
  type: string;
  programId: string;
  id: string;
  pooltype: string[];
  mintAmountA: number;
  mintAmountB: number;
  lpAmount: number;
  lpPrice?: number;
  lpMint: { address: string; decimals: number };
}

export interface PoolCoin { mint: string; symbol: string; decimals: number }

export interface Pool {
  id: string;
  keys: PoolKeys;
  lookupTable: string | null;
  a: PoolCoin;
  b: PoolCoin;
  lp: PoolCoin;
  reserveA: bigint;              // smallest units. loadPool reads these three from Solana (chainReserves);
  reserveB: bigint;              // poolFrom alone fills them from Raydium's API figures, for tests.
  lpSupply: bigint;
  name: string;                  // "SOL/USDC"
}

/**
 * Where the pool state stores its accounts, from liquidityStateV4Layout in raydium-sdk-V2 master
 * src/raydium/liquidity/layout.ts (read 8 Dec 2026): 32 u64 fields (256 bytes), then u128, u128, u64,
 * u128, u128, u64 (80 bytes), then public keys of 32 bytes each from byte 336 in this order.
 * Checked against the SOL/USDC pool on chain on 8 Dec 2026: every key matched Raydium's key API.
 */
const STATE_KEYS = ['baseVault', 'quoteVault', 'baseMint', 'quoteMint', 'lpMint', 'openOrders', 'marketId', 'marketProgramId', 'targetOrders'] as const;
const STATE_KEYS_AT = 336;

export function stateKeys(data: Uint8Array): Record<(typeof STATE_KEYS)[number], string> | null {
  if (data.length < STATE_KEYS_AT + 32 * STATE_KEYS.length) return null;
  const out = {} as Record<(typeof STATE_KEYS)[number], string>;
  STATE_KEYS.forEach((k, i) => { out[k] = new PublicKey(data.subarray(STATE_KEYS_AT + 32 * i, STATE_KEYS_AT + 32 * (i + 1))).toBase58(); });
  return out;
}

/**
 * Where the pool state keeps what the pool owes Raydium and how many shares exist, from the same layout:
 * baseNeedTakePnl and quoteNeedTakePnl are the 25th and 26th u64 (bytes 192 and 200), and lpReserve is the u64
 * after the twelve public keys (byte 720). Raydium's AMM v4 fees page (docs.raydium.io/products/amm-v4/fees,
 * read 8 Dec 2026) says the owed fees sit in the vaults but are left out of the reserves the pool trades on.
 * Checked on 8 Dec 2026 by simulating a removal of 100 shares from the SOL/USDC pool: (vault less owed) x shares
 * / lpReserve matched what arrived to 0.0001% on both coins, while Raydium's API figures were 0.05% off.
 */
const NEED_TAKE_A_AT = 192;
const NEED_TAKE_B_AT = 200;
const LP_RESERVE_AT = 720;

export interface Reserves { reserveA: bigint; reserveB: bigint; lpSupply: bigint }

/** The pool's reserves and share count from its state and its two vault balances. Null when they cannot be read. */
export function chainReserves(data: Uint8Array, vaultA: bigint, vaultB: bigint): Reserves | null {
  if (data.length < LP_RESERVE_AT + 8) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const reserveA = vaultA - view.getBigUint64(NEED_TAKE_A_AT, true);
  const reserveB = vaultB - view.getBigUint64(NEED_TAKE_B_AT, true);
  const lpSupply = view.getBigUint64(LP_RESERVE_AT, true);
  if (reserveA <= BigInt(0) || reserveB <= BigInt(0) || lpSupply <= BigInt(0)) return null;
  return { reserveA, reserveB, lpSupply };
}

/** How far the figures read from Solana may sit from Raydium's API before the pool is refused, in percent. */
export const MAX_RESERVE_GAP_PCT = 0.5;

/** True when each figure read from Solana is within 0.5% of Raydium's own. A wider gap means one of them is wrong. */
export function reservesAgree(chain: Reserves, api: Reserves): boolean {
  const near = (x: bigint, y: bigint) => y > BigInt(0) && Math.abs(Number(x) / Number(y) - 1) * 100 <= MAX_RESERVE_GAP_PCT;
  return near(chain.reserveA, api.reserveA) && near(chain.reserveB, api.reserveB) && near(chain.lpSupply, api.lpSupply);
}

/** Null when the pool may be used, else the reason in a plain sentence. Pure, so it can be tested on the samples. */
export function admissionProblem(
  keys: PoolKeys, info: PoolInfo, owner: string | null, state: ReturnType<typeof stateKeys>, lpMint: string | null,
): string | null {
  if (info.type !== 'Standard') return 'yield0r only moves money into and out of Raydium standard pools, and this is not one.';
  if (info.programId !== RAYDIUM_AMM_V4 || keys.programId !== RAYDIUM_AMM_V4) return 'This pool runs on a Raydium program yield0r does not build for yet.';
  if ((info.pooltype ?? []).includes('StablePool')) return 'This is a Raydium stable pool, which yield0r does not build for yet.';
  if (owner !== RAYDIUM_AMM_V4) return 'The pool account on Solana is not owned by Raydium\'s standard pool program.';
  for (const c of [keys.mintA, keys.mintB]) {
    if (!regToken(c.address)) return `This pool holds a coin yield0r does not track (${c.symbol || c.address}).`;
    if (c.programId !== TOKEN_PROGRAM_ID.toBase58()) return `This pool holds ${regToken(c.address)!.symbol} under the newer token program, which yield0r does not build for in pools.`;
  }
  if (lpMint !== null && keys.mintLp.address !== lpMint) return 'The pool share coin named in the move is not this pool\'s.';
  if (info.lpMint?.address !== keys.mintLp.address) return 'Raydium gave two different share coins for this pool.';
  const want: Record<string, string> = {
    baseVault: keys.vault.A, quoteVault: keys.vault.B, baseMint: keys.mintA.address, quoteMint: keys.mintB.address,
    lpMint: keys.mintLp.address, openOrders: keys.openOrders, marketId: keys.marketId,
    marketProgramId: keys.marketProgramId, targetOrders: keys.targetOrders,
  };
  if (!state || Object.entries(want).some(([k, v]) => state[k as keyof typeof state] !== v)) {
    return 'Raydium\'s list of pool accounts does not match the pool on Solana.';
  }
  if (!(info.mintAmountA > 0 && info.mintAmountB > 0 && info.lpAmount > 0)) return 'This pool is empty.';
  return null;
}

const raw = (n: number, decimals: number) => toRaw(n.toFixed(decimals), decimals) ?? BigInt(0);

export function poolFrom(keys: PoolKeys & { lookupTableAccount?: string }, info: PoolInfo): Pool {
  const coin = (m: PoolKeys['mintA']): PoolCoin => ({ mint: m.address, symbol: regToken(m.address)?.symbol ?? m.symbol, decimals: m.decimals });
  const a = coin(keys.mintA);
  const b = coin(keys.mintB);
  return {
    id: keys.id, keys, lookupTable: keys.lookupTableAccount || null, a, b,
    lp: { mint: keys.mintLp.address, symbol: `${a.symbol}/${b.symbol} pool share`, decimals: keys.mintLp.decimals },
    reserveA: raw(info.mintAmountA, a.decimals), reserveB: raw(info.mintAmountB, b.decimals),
    lpSupply: raw(info.lpAmount, keys.mintLp.decimals), name: `${a.symbol}/${b.symbol}`,
  };
}

interface Answer<T> { success?: boolean; data?: (T | null)[] }

/** Fetch, check and admit a pool. Throws a PlainError with the reason when it is refused. */
export async function loadPool(conn: Connection, poolId: string, lpMint: string | null): Promise<Pool> {
  const [k, i] = await Promise.all([
    callJson<Answer<PoolKeys & { lookupTableAccount?: string }>>(`${RAYDIUM_API}/pools/key/ids?ids=${poolId}`),
    callJson<Answer<PoolInfo>>(`${RAYDIUM_API}/pools/info/ids?ids=${poolId}`),
  ]);
  const keys = k.data?.[0];
  const info = i.data?.[0];
  if (!keys || !info || keys.id !== poolId || info.id !== poolId) throw new PlainError('Raydium does not know this pool.');
  const [acct, vaultA, vaultB] = await withBackoff(() => conn.getMultipleAccountsInfo(
    [new PublicKey(poolId), new PublicKey(keys.vault.A), new PublicKey(keys.vault.B)], 'confirmed'));
  const why = admissionProblem(keys, info, acct?.owner.toBase58() ?? null, acct ? stateKeys(acct.data) : null, lpMint);
  if (why) throw new PlainError(why);
  // Amounts are worked out from what Solana holds now. Raydium's API figures lag, and only serve as a cross check.
  const pool = poolFrom(keys, info);
  const held = (v: typeof vaultA, mint: string): bigint | null => {
    if (!v || !v.owner.equals(TOKEN_PROGRAM_ID) || v.data.length < AccountLayout.span) return null;
    const a = AccountLayout.decode(v.data);
    return a.mint.toBase58() === mint && a.owner.toBase58() === keys.authority ? a.amount : null;
  };
  const a = held(vaultA, keys.mintA.address);
  const b = held(vaultB, keys.mintB.address);
  const chain = a === null || b === null ? null : chainReserves(acct!.data, a, b);
  if (!chain) throw new PlainError('The pool\'s balances on Solana could not be read, so the move was not built.');
  if (!reservesAgree(chain, pool)) {
    throw new PlainError('Raydium\'s figures for this pool do not match what Solana holds right now, so the move was not built. Try again in a minute.');
  }
  return { ...pool, ...chain };
}
