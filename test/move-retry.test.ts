// Swap retries: which failed test runs a second try can fix, the quote that leaves an exchange out, and the new sentences.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import labels from './fixtures/jup-program-id-to-label.json';
import quoteBnsol from './fixtures/jup-quote-usdc-bnsol.json';
import bnsolFail from './fixtures/jup-log-usdc-bnsol-fail.json';
import { Keypair } from '@solana/web3.js';
import { decideRetry, readSwapFailure, SwapRetries, MAX_ATTEMPTS, RETRY_WINDOW_MS } from '../src/lib/server/move/swapRetry';
import { getQuote } from '../src/lib/server/move/jupiterSwap';
import { plainError } from '../src/lib/server/move/simulate';
import { clearCache } from '../src/lib/server/cache';

/** The log tail of the failing run on 10 Dec 2026: wallet USDC 5 to BNSOL staking. */
const BNSOL_LOG = bnsolFail.logsTail;
/** Made up programs, not in Jupiter's list. */
const UNKNOWN = Keypair.generate().publicKey.toBase58();
const OTHER = Keypair.generate().publicKey.toBase58();
const JUP_SLIPPAGE_LOG = [
  'Program log: AnchorError occurred. Error Code: SlippageToleranceExceeded. Error Number: 6001. Error Message: Slippage tolerance exceeded.',
  'Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 failed: custom program error: 0x1771',
];
const SHORT_LOG = [
  'Transfer: insufficient lamports 19000000, need 23000000',
  `Program ${OTHER} failed: custom program error: 0x1`,
  'Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 failed: custom program error: 0x1',
];
const UNKNOWN_INNER_LOG = [
  `Program ${UNKNOWN} invoke [2]`,
  `Program ${UNKNOWN} failed: custom program error: 0x7`,
  'Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 failed: custom program error: 0x7',
];
const NO_JUPITER_LOG = [
  `Program ${OTHER} invoke [1]`,
  `Program ${OTHER} failed: custom program error: 0x1770`,
];

describe('decideRetry over log tails', () => {
  it('leaves out VaultLiquidUnstake after the BNSOL failure', () => {
    expect(readSwapFailure(BNSOL_LOG)).toEqual({ kind: 'inner', programId: '2rU1oCHtQ7WJUvy15tKtFvxdYNNSc3id7AzUcjeFSddo' });
    expect(decideRetry(BNSOL_LOG, labels)).toEqual({ retry: true, exclude: 'VaultLiquidUnstake' });
  });
  it('tries again with nothing left out after Jupiter\'s own slippage error', () => {
    expect(decideRetry(JUP_SLIPPAGE_LOG, labels)).toEqual({ retry: true, exclude: null });
    expect(decideRetry(['Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 failed: custom program error: 0x1771'], labels)).toEqual({ retry: true, exclude: null });
  });
  it('does not try again when the wallet is short of SOL', () => {
    expect(decideRetry(SHORT_LOG, labels)).toEqual({ retry: false });
  });
  it('tries again with nothing left out when the inner program is not in the list, or the list is missing', () => {
    expect(decideRetry(UNKNOWN_INNER_LOG, labels)).toEqual({ retry: true, exclude: null });
    expect(decideRetry(BNSOL_LOG, null)).toEqual({ retry: true, exclude: null });
  });
  it('does not try again when Jupiter did not fail', () => {
    expect(decideRetry(NO_JUPITER_LOG, labels)).toEqual({ retry: false });
    expect(decideRetry([], labels)).toEqual({ retry: false });
    expect(decideRetry(['Program x failed: is not a recent slot'], labels)).toEqual({ retry: false });
  });
});

describe('SwapRetries', () => {
  beforeEach(() => {
    clearCache();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(labels), { status: 200 })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('makes at most three attempts, adds labels up, and tries with nothing new left out only once', async () => {
    const r = new SwapRetries(Date.now());
    expect(await r.next(BNSOL_LOG)).toBe(true);
    expect(r.excluded).toEqual(['VaultLiquidUnstake']);
    expect(await r.next(BNSOL_LOG)).toBe(true);
    expect(r.attempts).toBe(MAX_ATTEMPTS);
    expect(await r.next(JUP_SLIPPAGE_LOG)).toBe(false);
    const s = new SwapRetries(Date.now());
    expect(await s.next(JUP_SLIPPAGE_LOG)).toBe(true);
    expect(await s.next(JUP_SLIPPAGE_LOG)).toBe(false);
    expect(s.attempts).toBe(2);
  });

  it('starts no attempt once 25 seconds have passed', async () => {
    let now = 1_000;
    const r = new SwapRetries(now, () => now);
    now += RETRY_WINDOW_MS;
    expect(await r.next(BNSOL_LOG)).toBe(false);
    expect(r.attempts).toBe(1);
  });

  it('still tries again with nothing left out when the label list cannot be had', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const r = new SwapRetries(Date.now());
    expect(await r.next(BNSOL_LOG)).toBe(true);
    expect(r.excluded).toEqual([]);
  });
});

describe('getQuote excludeDexes', () => {
  let urls: string[] = [];
  beforeEach(() => {
    urls = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { urls.push(String(u)); return new Response(JSON.stringify(quoteBnsol), { status: 200 }); }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('joins the labels with commas, and leaves the parameter out when the list is empty', async () => {
    await getQuote(quoteBnsol.inputMint, quoteBnsol.outputMint, BigInt(5_000_000), 50, undefined, ['VaultLiquidUnstake', 'Sanctum']);
    await getQuote(quoteBnsol.inputMint, quoteBnsol.outputMint, BigInt(5_000_000), 50, undefined, []);
    await getQuote(quoteBnsol.inputMint, quoteBnsol.outputMint, BigInt(5_000_000), 50);
    expect(new URL(urls[0]).searchParams.get('excludeDexes')).toBe('VaultLiquidUnstake,Sanctum');
    expect(urls[0]).toContain('excludeDexes=VaultLiquidUnstake%2CSanctum');
    expect(new URL(urls[1]).searchParams.has('excludeDexes')).toBe(false);
    expect(new URL(urls[2]).searchParams.has('excludeDexes')).toBe(false);
  });
});

describe('plainError, new sentences', () => {
  const err = { InstructionError: [3, { Custom: 1 }] };
  it('says how much SOL the wallet is short, rounded up to 4 places', () => {
    expect(plainError(err, ['Transfer: insufficient lamports 4000000, need 26810001'])).toBe(
      'The wallet is about 0.0229 SOL short. The place you are maxxing to locks a small deposit to open its accounts, and you get it back when they close.');
    expect(plainError(err, ['Transfer: insufficient lamports 1, need 2039281'])).toMatch(/^The wallet is about 0.0021 SOL short\./);
  });
  it('names a swap that failed its own price check, but not Jupiter\'s own slippage error', () => {
    expect(plainError(err, BNSOL_LOG)).toBe('A swap on this route failed its own price check. Try a different amount.');
    expect(plainError(err, JUP_SLIPPAGE_LOG)).toBe('The price moved more than the slippage allows. Try again.');
  });
});

describe('destName', () => {
  it('words the destination as the plan does', async () => {
    const { destName } = await import('../src/lib/server/move/poolOut');
    const usd = { mint: quoteBnsol.inputMint, decimals: 6, symbol: 'PYUSD' };
    expect(destName({ ...usd, protocol: 'kamino-lend' })).toBe('PYUSD on Kamino Lend');
    expect(destName({ ...usd, protocol: 'jupiter-lend' })).toBe('PYUSD on Jupiter Lend');
    expect(destName({ ...usd, protocol: 'wallet' })).toBe('PYUSD in your wallet');
  });
});
