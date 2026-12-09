// Jupiter swap (Metis, v1): quote, then the instructions for that quote.
// Docs: https://developers.jup.ag/docs/api-reference/swap/v1/quote and .../swap-instructions
import type { TransactionInstruction } from '@solana/web3.js';
import { callJson, JUP_BASE } from './http';
import { fromJupiter, type JupIx } from './ix';

/** Jupiter's swap program, as returned in swapInstruction.programId and named in the swap-instructions docs. */
export const JUP_SWAP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';

export interface Quote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: { swapInfo: { label?: string; ammKey?: string } }[];
  [k: string]: unknown;
}

/**
 * `excludeDexes` takes Jupiter's exchange labels, joined by commas. A label Jupiter does not know is ignored
 * without an error (seen 10 Dec 2026).
 */
export async function getQuote(
  inputMint: string, outputMint: string, amountRaw: bigint, slippageBps: number, maxAccounts?: number, excludeDexes: string[] = [],
): Promise<Quote> {
  const q = new URLSearchParams({
    inputMint, outputMint, amount: amountRaw.toString(), slippageBps: String(slippageBps),
  });
  if (maxAccounts) q.set('maxAccounts', String(maxAccounts));
  if (excludeDexes.length > 0) q.set('excludeDexes', excludeDexes.join(','));
  return callJson<Quote>(`${JUP_BASE}/swap/v1/quote?${q}`);
}

export function routeLabels(q: Quote): string[] {
  const out: string[] = [];
  for (const r of q.routePlan ?? []) {
    const l = r.swapInfo?.label;
    if (l && !out.includes(l)) out.push(l);
  }
  return out;
}

interface SwapIxResponse {
  computeBudgetInstructions?: JupIx[];
  setupInstructions?: JupIx[];
  swapInstruction?: JupIx;
  cleanupInstruction?: JupIx | null;
  otherInstructions?: JupIx[];
  addressLookupTableAddresses?: string[];
}

export interface SwapIxs {
  computeBudget: TransactionInstruction[];
  /** setup, swap, cleanup, other: in the order they must run */
  main: TransactionInstruction[];
  lookupTables: string[];
}

export async function getSwapIxs(quote: Quote, userPublicKey: string): Promise<SwapIxs> {
  const res = await callJson<SwapIxResponse>(`${JUP_BASE}/swap/v1/swap-instructions`, {
    body: { userPublicKey, quoteResponse: quote, wrapAndUnwrapSol: true },
  });
  if (!res.swapInstruction) throw new Error('Jupiter returned no swap instruction.');
  const main = [
    ...(res.setupInstructions ?? []),
    res.swapInstruction,
    ...(res.cleanupInstruction ? [res.cleanupInstruction] : []),
    ...(res.otherInstructions ?? []),
  ].map(fromJupiter);
  return {
    computeBudget: (res.computeBudgetInstructions ?? []).map(fromJupiter),
    main,
    lookupTables: res.addressLookupTableAddresses ?? [],
  };
}
