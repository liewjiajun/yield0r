// Run a transaction on mainnet without signing it, and say what happened in plain words.
import type { Connection, PublicKey, VersionedTransaction } from '@solana/web3.js';
import { withBackoff } from '../rpc';
import type { MoveSimulation } from '../../types';

export interface SimResult extends MoveSimulation {
  /** Lamports after the run for each watched address, in the order asked. Null when not returned. */
  postLamports: (number | null)[];
}

const TAIL = 10;

/** Jupiter swap program errors, from its published error list (6001 = slippage tolerance exceeded). */
function plainError(err: unknown, logs: string[]): string {
  const text = JSON.stringify(err);
  const joined = logs.join('\n');
  if (/InvalidAccountForFee/.test(text)) return 'Solana says this address cannot pay network fees, so it cannot make a move. It may not be an ordinary wallet.';
  const short = joined.match(/insufficient lamports (\d+), need (\d+)/);
  if (short) {
    const sol = (n: string) => (Number(n) / 1e9).toFixed(4);
    return `The wallet does not have enough SOL for this move: one step needs ${sol(short[2])} SOL and ${sol(short[1])} SOL is left at that point.`;
  }
  if (/AccountNotFound/.test(text)) return 'The wallet has no SOL on chain, so it cannot pay the network fee.';
  if (/InsufficientFundsForFee/.test(text)) return 'The wallet does not have enough SOL to pay the network fee.';
  if (/InsufficientFundsForRent/.test(text)) return 'The wallet does not have enough SOL to open the accounts this move needs.';
  if (/SlippageToleranceExceeded|0x1771/.test(joined)) return 'The price moved more than the slippage allows. Try again.';
  if (/insufficient funds/i.test(joined)) return 'The wallet does not hold enough of the coin for this amount.';
  if (/insufficient lamports/i.test(joined)) return 'The wallet does not have enough SOL for this move and its fees.';
  if (/exceeded CUs meter|computational budget exceeded/i.test(joined)) return 'The move needs more computing than one transaction allows.';
  if (/is not a recent slot/.test(joined)) return 'Kamino prepared the account setup for a slot the network had not reached or has passed. Make the plan again.';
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
