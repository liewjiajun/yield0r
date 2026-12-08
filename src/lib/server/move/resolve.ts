// Check a MoveRequest and work out the exact amount leaving the source.
import { PublicKey, type Connection } from '@solana/web3.js';
import type { MoveLeg, MoveRequest } from '../../types';
import { ataBalanceRaw, solBalanceLamports, tokenBalanceRaw } from './chain';
import { jupLendPositionRaw } from './jupiterLend';
import { kaminoDepositWhole } from './kamino';
import { pretty, toRaw, toWhole, wholeFloor } from './units';

export const WSOL = 'So11111111111111111111111111111111111111112';
export const SOL_KEEP_LAMPORTS = BigInt(20_000_000);      // 0.02 SOL stays in the wallet for fees
const PROTOCOLS = ['wallet', 'jupiter-lend', 'kamino-lend', 'lst', 'raydium-lp'];

export const PROTOCOL_NAME: Record<string, string> = {
  wallet: 'your wallet', 'jupiter-lend': 'Jupiter Lend', 'kamino-lend': 'Kamino Lend', lst: 'your wallet',
  'raydium-lp': 'a Raydium pool',
};

export type Checked =
  | { ok: true; wallet: PublicKey; from: MoveLeg; to: MoveLeg; slippageBps: number }
  | { ok: false; error: string };

function validKey(s: unknown): PublicKey | null {
  if (typeof s !== 'string' || s.length < 32 || s.length > 44) return null;
  try { return new PublicKey(s); } catch { return null; }
}

function legError(leg: MoveLeg | undefined, side: string): string | null {
  if (!leg || typeof leg !== 'object') return `The ${side} side of the move is missing.`;
  if (!PROTOCOLS.includes(leg.protocol)) return `The ${side} side names a place yield0r cannot move money to or from.`;
  if (!validKey(leg.mint)) return `The ${side} coin address is not a valid Solana address.`;
  if (!Number.isInteger(leg.decimals) || leg.decimals < 0 || leg.decimals > 18) return `The ${side} coin has no valid number of decimals.`;
  if (leg.protocol === 'kamino-lend' && (!validKey(leg.kamino?.market) || !validKey(leg.kamino?.reserve))) {
    return `The ${side} side is on Kamino Lend but does not say which market and reserve.`;
  }
  if (leg.protocol === 'raydium-lp' && !validKey(leg.pool)) return `The ${side} side is a Raydium pool but does not say which pool.`;
  return null;
}

const IN_WALLET = ['wallet', 'lst'];

/** Two legs are the same place when they hold the same coin there. A staking coin in the wallet is just a wallet coin. */
export function sameLeg(a: MoveLeg, b: MoveLeg): boolean {
  if (a.mint !== b.mint) return false;
  if (IN_WALLET.includes(a.protocol) && IN_WALLET.includes(b.protocol)) return true;
  return a.protocol === b.protocol && (a.kamino?.reserve ?? '') === (b.kamino?.reserve ?? '') && (a.pool ?? '') === (b.pool ?? '');
}

export function checkRequest(req: MoveRequest): Checked {
  if (!req || typeof req !== 'object') return { ok: false, error: 'The move request is empty.' };
  const wallet = validKey(req.wallet);
  if (!wallet) return { ok: false, error: 'That is not a valid Solana wallet address.' };
  if (!PublicKey.isOnCurve(wallet.toBytes())) return { ok: false, error: 'That address belongs to a program, not to a wallet that can sign.' };
  const e = legError(req.from, 'from') ?? legError(req.to, 'to');
  if (e) return { ok: false, error: e };
  if (req.from.protocol === 'raydium-lp' && req.to.protocol === 'raydium-lp') {
    return { ok: false, error: 'Moving from one pool straight into another is not built yet. Take it out to your wallet first.' };
  }
  if (req.exitBoth !== undefined && req.exitBoth !== false && !(req.exitBoth === true && req.from.protocol === 'raydium-lp')) {
    return { ok: false, error: 'Taking both coins out as they are only applies to a move out of a pool.' };
  }
  if (sameLeg(req.from, req.to)) return { ok: false, error: 'The money is already there: the start and the destination are the same.' };
  const amount = typeof req.amount === 'string' ? req.amount.trim() : '';
  if (amount !== 'max') {
    const raw = toRaw(amount, req.from.decimals);
    if (raw === null || raw <= BigInt(0)) return { ok: false, error: 'The amount must be a number above zero, or "max".' };
  }
  const s = req.slippageBps ?? 50;
  if (!Number.isInteger(s) || s < 1 || s > 1000) return { ok: false, error: 'Slippage must be between 0.01% and 10%.' };
  return { ok: true, wallet, from: req.from, to: req.to, slippageBps: s };
}

/** What the source holds, in the smallest unit, and how much of it "max" may take. */
async function available(conn: Connection, wallet: PublicKey, from: MoveLeg): Promise<{ held: bigint; usable: bigint }> {
  const w = wallet.toBase58();
  if (from.protocol === 'jupiter-lend') {
    const held = await jupLendPositionRaw(w, from.mint);
    return { held, usable: held };
  }
  if (from.protocol === 'raydium-lp') {
    // The pool instruction reads the LP coin from the wallet's standard account only, so that is what counts.
    const held = await ataBalanceRaw(conn, wallet, from.mint);
    return { held, usable: held };
  }
  if (from.protocol === 'kamino-lend') {
    const whole = await kaminoDepositWhole(w, from.kamino!.market, from.kamino!.reserve);
    const held = toRaw(wholeFloor(whole, from.decimals), from.decimals) ?? BigInt(0);
    return { held, usable: held };
  }
  if (from.mint === WSOL) {
    const held = await solBalanceLamports(conn, wallet);
    return { held, usable: held > SOL_KEEP_LAMPORTS ? held - SOL_KEEP_LAMPORTS : BigInt(0) };
  }
  const held = await tokenBalanceRaw(conn, wallet, from.mint);
  return { held, usable: held };
}

export type Resolved = { ok: true; amountRaw: bigint; amountWhole: string } | { ok: false; error: string };

export async function resolveAmount(conn: Connection, wallet: PublicKey, from: MoveLeg, amount: string): Promise<Resolved> {
  const where = PROTOCOL_NAME[from.protocol];
  const { held, usable } = await available(conn, wallet, from);
  if (held <= BigInt(0)) return { ok: false, error: `There is no ${from.symbol} in ${where} to move.` };
  if (amount.trim() === 'max') {
    if (usable <= BigInt(0)) return { ok: false, error: `The wallet has too little SOL: 0.02 SOL stays behind to pay fees.` };
    return { ok: true, amountRaw: usable, amountWhole: toWhole(usable, from.decimals) };
  }
  const raw = toRaw(amount, from.decimals)!;
  if (from.mint === WSOL && from.protocol === 'wallet' && raw > usable) {
    return { ok: false, error: `Only ${pretty(toWhole(usable, 9))} SOL can move from this wallet: 0.02 SOL stays behind to pay fees.` };
  }
  if (raw > held) {
    return { ok: false, error: `There is only ${pretty(toWhole(held, from.decimals))} ${from.symbol} in ${where}.` };
  }
  return { ok: true, amountRaw: raw, amountWhole: toWhole(raw, from.decimals) };
}
