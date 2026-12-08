// The parts of a plan that depend on how the groups were packed: where the money waits, and the pool fields.
import type { MovePlan } from '../../types';
import type { Built } from './build';
import type { Draft } from './pack';
import { MAX_TXS } from './pack';
import { pretty, toWhole } from './units';

const WORDS = ['', 'one', 'two', 'three'];

export function tooLargeText(): string {
  return `This move is too large to fit in ${WORDS[MAX_TXS]} Solana transactions.`;
}

/** For each transaction, the index of its last group in `built.groups`. */
export function lastGroupOf(built: Built, drafts: Draft[]): number[] {
  return drafts.map((d) => built.groups.indexOf(d.groups[d.groups.length - 1]));
}

/**
 * One entry per transaction: where the money is once it has landed and the next one has not. The last is where the
 * move ends. A transaction with no group of its own cannot happen, but falls back to the move's end.
 */
export function waitsAs(built: Built, drafts: Draft[]): string[] {
  const end = built.after[built.after.length - 1] ?? 'where it started';
  return lastGroupOf(built, drafts).map((g) => built.after[g] ?? end);
}

/** The SOL the move has sent out or brought in by the end of the first transaction, before fees and rent. */
export function nativeAfterFirst(built: Built, drafts: Draft[]): bigint {
  const g = lastGroupOf(built, drafts)[0];
  return built.nativeAfter[g] ?? BigInt(0);
}

/**
 * The warning for a move of more than one transaction. It names where the money waits from the packing itself,
 * because the cut can now fall anywhere: after a withdrawal the money waits as the coin it left as, not as the
 * coin it was heading for.
 */
export function manyTxWarning(built: Built, drafts: Draft[]): string | null {
  if (drafts.length < 2) return null;
  const w = waitsAs(built, drafts);
  return `This move needs ${WORDS[drafts.length]} transactions. Your wallet asks once. If the second one fails, your money waits ${w[0]}.`
    + (drafts.length > 2 ? ` If the third one fails, it waits ${w[1]}.` : '');
}

/** The pool fields of a plan, when a pool is one end of the move. */
export function planExtras(built: Built): Partial<MovePlan> {
  const p = built.pool;
  if (!p) return {};
  return {
    lp: p.lp,
    leftover: p.leftover.map((c) => ({ symbol: c.symbol, amount: pretty(toWhole(c.raw, c.decimals)) })),
  };
}

/** How far a pool's balances are taken to drift between reading them and the test run, in basis points (0.02%). */
export const POOL_DRIFT_BPS = 2;
/** SOL noise above which a rent figure for a pool move is not shown: a quarter of one token account's deposit. */
export const RENT_NOISE_LAMPORTS = 500_000;

/**
 * Rent is worked out as the SOL the wallet lost beyond the fee and the SOL the move itself sent or brought. A pool
 * pays out or takes SOL at whatever it holds when the transaction runs, so that figure is an estimate. When the
 * estimate could be off by more than the noise limit, the difference is not rent and must not be shown as rent.
 * Seen on 8 Dec 2026: a test run taking 7,724 SOL out of a pool showed 4.39 SOL as "locked as rent".
 */
export function rentMeasurable(isPoolMove: boolean, nativeLamports: bigint): boolean {
  if (!isPoolMove) return true;
  const size = nativeLamports < BigInt(0) ? -nativeLamports : nativeLamports;
  return (size * BigInt(POOL_DRIFT_BPS)) / BigInt(10_000) <= BigInt(RENT_NOISE_LAMPORTS);
}
