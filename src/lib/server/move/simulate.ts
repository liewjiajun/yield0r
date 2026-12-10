// Run a transaction on mainnet without signing it, and say what happened in plain words.
import type { Connection, PublicKey, VersionedTransaction } from '@solana/web3.js';
import { withBackoff } from '../rpc';
import type { MoveSimulation } from '../../types';
import { JUP_SWAP } from './jupiterSwap';

export interface SimResult extends MoveSimulation {
  /** Lamports after the run for each watched address, in the order asked. Null when not returned. */
  postLamports: (number | null)[];
}

const TAIL = 10;

/** Lamports as SOL, rounded up to 4 places, without trailing zeros. */
function solUp(lamports: bigint): string {
  const step = BigInt(100_000);                        // 0.0001 SOL
  const units = (lamports + step - BigInt(1)) / step;
  const whole = units / BigInt(10_000);
  const frac = (units % BigInt(10_000)).toString().padStart(4, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

/** True when an Anchor error message about slippage came from a program other than Jupiter's swap program. */
function innerSlippage(logs: string[]): boolean {
  const at = logs.findIndex((l) => /Error Message: [^\n]*slippage/i.test(l));
  if (at < 0) return false;
  const failed = logs.slice(at).map((l) => /^Program (\w+) failed/.exec(l)?.[1]).find((id) => id !== undefined);
  return failed !== undefined && failed !== JUP_SWAP;
}

/** Jupiter swap program errors, from its published error list (6001 = slippage tolerance exceeded). */
export function plainError(err: unknown, logs: string[]): string {
  const text = JSON.stringify(err);
  const joined = logs.join('\n');
  if (/InvalidAccountForFee/.test(text)) return 'Solana says this address cannot pay network fees, so it cannot make a maxx. It may not be an ordinary wallet.';
  const short = joined.match(/insufficient lamports (\d+), need (\d+)/);
  if (short && BigInt(short[2]) > BigInt(short[1])) {
    return `The wallet is about ${solUp(BigInt(short[2]) - BigInt(short[1]))} SOL short. The place you are maxxing to locks a small deposit to open its accounts, and you get it back when they close.`;
  }
  if (/AccountNotFound/.test(text)) return 'The wallet has no SOL on chain, so it cannot pay the network fee.';
  if (/InsufficientFundsForFee/.test(text)) return 'The wallet does not have enough SOL to pay the network fee.';
  if (/InsufficientFundsForRent/.test(text)) return 'The wallet does not have enough SOL to open the accounts this maxx needs.';
  if (/SlippageToleranceExceeded|0x1771/.test(joined)) return 'The price moved more than the slippage allows. Try again.';
  if (/insufficient funds/i.test(joined)) return 'The wallet does not hold enough of the coin for this amount.';
  if (/insufficient lamports/i.test(joined)) return 'The wallet does not have enough SOL for this maxx and its fees.';
  if (/exceeded CUs meter|computational budget exceeded/i.test(joined)) return 'The maxx needs more computing than one transaction allows.';
  if (/is not a recent slot/.test(joined)) return 'Kamino prepared the account setup for a slot the network had not reached or has passed. Make the plan again.';
  // Only seen once the swap retries in plan.ts did not help.
  if (innerSlippage(logs)) return 'A swap on this route failed its own price check. Try a different amount.';
  const anchor = joined.match(/Error Message: ([^.\n]+)/);
  if (anchor) return `The test run failed: ${anchor[1]}.`;
  return `The test run failed on Solana (${text.slice(0, 120)}).`;
}

/**
 * Simulate with sigVerify off and a fresh blockhash, as the wallet would send it.
 * `watch` lists addresses whose lamports after the run we want back (the wallet first).
 */
export async function simulateTx(conn: Connection, tx: VersionedTransaction, watch: PublicKey[], preWalletLamports: number | null): Promise<SimResult> {
  try {
    const res = await withBackoff(() => conn.simulateTransaction(tx, {
      sigVerify: false,
      replaceRecentBlockhash: true,
      commitment: 'confirmed',
      accounts: { encoding: 'base64', addresses: watch.map((w) => w.toBase58()) },
    }));
    const v = res.value;
    const logs = v.logs ?? [];
    const post = (v.accounts ?? []).map((a) => (a ? a.lamports : null));
    while (post.length < watch.length) post.push(null);
    const walletAfter = post[0];
    const solChange = walletAfter !== null && preWalletLamports !== null ? (walletAfter - preWalletLamports) / 1e9 : null;
    return {
      ran: true,
      ok: !v.err,
      unitsConsumed: v.unitsConsumed ?? null,
      solChange,
      error: v.err ? plainError(v.err, logs) : null,
      logsTail: logs.slice(-TAIL),
      postLamports: post,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ran: true, ok: false, unitsConsumed: null, solChange: null,
      error: `The test run could not be done: ${msg.slice(0, 160)}`, logsTail: [], postLamports: watch.map(() => null),
    };
  }
}

/** The entry for a transaction that depends on an earlier one and so cannot be tried yet. */
export function notRun(): SimResult {
  return { ran: false, ok: true, unitsConsumed: null, solChange: null, error: null, logsTail: [], postLamports: [] };
}
