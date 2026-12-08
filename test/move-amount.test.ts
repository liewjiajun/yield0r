// The server's amount for a move: wallet SOL always keeps 0.02 SOL for fees, a typed amount included.
import { describe, expect, it } from 'vitest';
import { Keypair, type Connection } from '@solana/web3.js';
import { resolveAmount, SOL_KEEP_LAMPORTS, WSOL } from '../src/lib/server/move/resolve';
import { SOL_KEEP } from '../src/lib/client/amount';
import type { MoveLeg } from '../src/lib/types';

const SOL: MoveLeg = { protocol: 'wallet', mint: WSOL, decimals: 9, symbol: 'SOL' };
const USDC: MoveLeg = { protocol: 'wallet', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6, symbol: 'USDC' };
const wallet = Keypair.generate().publicKey;

/** A connection that knows only the wallet's SOL and one token balance. */
function conn(lamports: number, tokenRaw = '0'): Connection {
  return {
    getBalance: async () => lamports,
    getParsedTokenAccountsByOwner: async () => ({ value: [{ account: { data: { parsed: { info: { tokenAmount: { amount: tokenRaw } } } } } }] }),
  } as unknown as Connection;
}

describe('resolveAmount for wallet SOL', () => {
  it('the client keeps the same 0.02 SOL as the server', () => {
    expect(BigInt(SOL_KEEP.replace('0.', '').padEnd(9, '0'))).toBe(SOL_KEEP_LAMPORTS);
  });

  it('refuses a typed amount above what may leave, naming what can', async () => {
    const r = await resolveAmount(conn(420_000_000), wallet, SOL, '0.41');
    expect(r).toEqual({ ok: false, error: 'Only 0.4 SOL can move from this wallet: 0.02 SOL stays behind to pay fees.' });
  });

  it('refuses the whole balance typed in, which would leave nothing for fees', async () => {
    const r = await resolveAmount(conn(420_000_000), wallet, SOL, '0.42');
    expect(r.ok).toBe(false);
  });

  it('takes a typed amount up to exactly what may leave', async () => {
    const r = await resolveAmount(conn(420_000_000), wallet, SOL, '0.4');
    expect(r).toEqual({ ok: true, amountRaw: BigInt(400_000_000), amountWhole: '0.4' });
  });

  it('keeps "max" as before: everything less 0.02 SOL', async () => {
    const r = await resolveAmount(conn(420_000_000), wallet, SOL, 'max');
    expect(r).toEqual({ ok: true, amountRaw: BigInt(400_000_000), amountWhole: '0.4' });
  });

  it('keeps the too little SOL sentence for "max" with under 0.02 SOL', async () => {
    const r = await resolveAmount(conn(10_000_000), wallet, SOL, 'max');
    expect(r).toEqual({ ok: false, error: 'The wallet has too little SOL: 0.02 SOL stays behind to pay fees.' });
  });
});

describe('resolveAmount for other coins is unchanged', () => {
  it('takes a typed amount up to the whole balance', async () => {
    const r = await resolveAmount(conn(0, '5000000'), wallet, USDC, '5');
    expect(r).toEqual({ ok: true, amountRaw: BigInt(5_000_000), amountWhole: '5' });
  });

  it('refuses more than the balance with the same sentence as before', async () => {
    const r = await resolveAmount(conn(0, '5000000'), wallet, USDC, '6');
    expect(r).toEqual({ ok: false, error: 'There is only 5 USDC in your wallet.' });
  });
});
