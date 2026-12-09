// When a move's test run fails inside its Jupiter swap, decide whether a second try with a fresh quote can fix it,
// and which exchange to leave out of that quote. See docs/POOL-MOVES.md, "Swap retries".
import { cached } from '../cache';
import { callJson, JUP_BASE } from './http';
import { JUP_SWAP } from './jupiterSwap';

/** At most this many attempts at a plan in all. */
export const MAX_ATTEMPTS = 3;
/** No new attempt once this long has passed since the request started. The route's own limit is 60 seconds. */
export const RETRY_WINDOW_MS = 25_000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Failures that a fresh quote cannot fix: the wallet is short, the move is too big, or Kamino has its own retry. */
const NOT_SWAP = /insufficient lamports|insufficient funds|InsufficientFunds|exceeded CUs meter|computational budget exceeded|is not a recent slot/i;

/** What the log tail of a failed run says about the swap. */
export type SwapFailure =
  | { kind: 'none' }                       // not a swap failure, or not one a second try fixes
  | { kind: 'slippage' }                   // Jupiter's own slippage check
  | { kind: 'inner'; programId: string };  // a program Jupiter called failed

const FAILED = /^Program (\w+) failed/;

export function readSwapFailure(logs: string[]): SwapFailure {
  if (logs.some((l) => NOT_SWAP.test(l))) return { kind: 'none' };
  const jupAt = logs.findIndex((l) => FAILED.exec(l)?.[1] === JUP_SWAP);
  if (jupAt < 0) {
    // The tail can be cut before Jupiter's own failed line, but its slippage error names itself.
    return logs.some((l) => /SlippageToleranceExceeded/.test(l)) ? { kind: 'slippage' } : { kind: 'none' };
  }
  // The nearest failed program before Jupiter's own line is the one Jupiter called, so it is the exchange.
  // Jupiter passes that program's error code up as its own, so this is read before Jupiter's code.
  for (let i = jupAt - 1; i >= 0; i--) {
    const id = FAILED.exec(logs[i])?.[1];
    if (id && id !== JUP_SWAP) return { kind: 'inner', programId: id };
  }
  if (/0x1771\b/.test(logs[jupAt]) || logs.some((l) => /SlippageToleranceExceeded/.test(l))) return { kind: 'slippage' };
  // Jupiter failed on its own for another reason: a fresh quote is not known to fix that.
  return { kind: 'none' };
}

/** What to do next. `exclude` is the label to leave out, or null for a fresh quote with nothing new left out. */
export type RetryDecision = { retry: false } | { retry: true; exclude: string | null };

/** The decision for one log tail, given Jupiter's program id to label list (null when it could not be had). */
export function decideRetry(logs: string[], labels: Record<string, string> | null): RetryDecision {
  const f = readSwapFailure(logs);
  if (f.kind === 'none') return { retry: false };
  if (f.kind === 'inner') return { retry: true, exclude: labels?.[f.programId] ?? null };
  return { retry: true, exclude: null };
}

/** Jupiter's program id to exchange label list, kept for a day. Null when it cannot be fetched. */
export async function programLabels(): Promise<Record<string, string> | null> {
  try {
    return await cached('jup:program-id-to-label', DAY_MS, () =>
      callJson<Record<string, string>>(`${JUP_BASE}/swap/v1/program-id-to-label`, { timeoutMs: 8_000, retries: 1 }));
  } catch {
    return null;
  }
}

/**
 * Tracks the tries of one plan. `next` takes the failed run's log tail and says whether to try again, adding any
 * new label to `excluded`. A try with nothing new left out happens once at most, so a failure that keeps coming
 * back does not use up every attempt.
 */
export class SwapRetries {
  attempts = 1;
  excluded: string[] = [];
  private freshUsed = false;

  constructor(private started: number, private now: () => number = Date.now) {}

  async next(logs: string[]): Promise<boolean> {
    if (this.attempts >= MAX_ATTEMPTS || this.now() - this.started >= RETRY_WINDOW_MS) return false;
    const f = readSwapFailure(logs);
    if (f.kind === 'none') return false;
    const d = decideRetry(logs, f.kind === 'inner' ? await programLabels() : null);
    if (!d.retry) return false;
    if (d.exclude && !this.excluded.includes(d.exclude)) {
      this.excluded.push(d.exclude);
    } else {
      if (this.freshUsed) return false;
      this.freshUsed = true;
    }
    this.attempts++;
    return true;
  }
}
