import { describe, expect, it } from 'vitest';
import { Keypair, PublicKey } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { pretty, toRaw, toWhole, wholeFloor } from '../src/lib/server/move/units';
import { checkRequest, sameLeg } from '../src/lib/server/move/resolve';
import type { MoveLeg, MoveRequest } from '../src/lib/types';

describe('amounts', () => {
  it('converts whole coins to the smallest unit without floating point', () => {
    expect(toRaw('1250.5', 6)).toBe(BigInt(1_250_500_000));
    expect(toRaw('0.000001', 6)).toBe(BigInt(1));
    expect(toRaw('0.0000019', 6)).toBe(BigInt(1));
    expect(toRaw('.5', 9)).toBe(BigInt(500_000_000));
    expect(toRaw('12', 0)).toBe(BigInt(12));
    expect(toRaw('1e3', 6)).toBeNull();
    expect(toRaw('-1', 6)).toBeNull();
    expect(toRaw('', 6)).toBeNull();
  });

  it('converts back without exponent notation', () => {
    expect(toWhole(BigInt(1_250_500_000), 6)).toBe('1250.5');
    expect(toWhole(BigInt(1), 9)).toBe('0.000000001');
    expect(toWhole(BigInt(0), 6)).toBe('0');
    expect(toWhole(BigInt('123456789012345678901'), 6)).toBe('123456789012345.678901');
  });

  it('cuts Kamino long decimals down to what the coin holds', () => {
    expect(wholeFloor('0.92222091998748084666', 8)).toBe('0.92222091');
    expect(wholeFloor('junk', 6)).toBe('0');
  });

  it('groups thousands for labels', () => {
    expect(pretty('1250000.5')).toBe('1,250,000.5');
    expect(pretty('12')).toBe('12');
  });
});

const USDC: MoveLeg = { protocol: 'wallet', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6, symbol: 'USDC' };
const JL_USDC: MoveLeg = { ...USDC, protocol: 'jupiter-lend' };
const wallet = Keypair.generate().publicKey.toBase58();
const req = (over: Partial<MoveRequest>): MoveRequest => ({ wallet, from: USDC, to: JL_USDC, amount: '10', ...over });

describe('checkRequest', () => {
  it('accepts a plain request and fills the default slippage', () => {
    const c = checkRequest(req({}));
    expect(c.ok).toBe(true);
    if (c.ok) expect(c.slippageBps).toBe(50);
  });

  it('refuses a bad wallet, a program address, the same place twice and bad amounts', () => {
    expect(checkRequest(req({ wallet: 'nope' })).ok).toBe(false);
    const tokenAccount = getAssociatedTokenAddressSync(new PublicKey(USDC.mint), new PublicKey(wallet)).toBase58();
    const pda = checkRequest(req({ wallet: tokenAccount }));
    expect(pda.ok).toBe(false);
    if (!pda.ok) expect(pda.error).toMatch(/program/);
    expect(checkRequest(req({ to: USDC })).ok).toBe(false);
    expect(checkRequest(req({ amount: '0' })).ok).toBe(false);
    expect(checkRequest(req({ amount: 'lots' })).ok).toBe(false);
    expect(checkRequest(req({ amount: 'max' })).ok).toBe(true);
    expect(checkRequest(req({ slippageBps: 5000 })).ok).toBe(false);
  });

  it('needs a market and reserve for Kamino', () => {
    const k = checkRequest(req({ to: { ...USDC, protocol: 'kamino-lend' } }));
    expect(k.ok).toBe(false);
    if (!k.ok) expect(k.error).toMatch(/market and reserve/);
  });

  it('tells Kamino reserves apart', () => {
    const a: MoveLeg = { ...USDC, protocol: 'kamino-lend', kamino: { market: wallet, reserve: wallet } };
    const b: MoveLeg = { ...a, kamino: { market: wallet, reserve: USDC.mint } };
    expect(sameLeg(a, a)).toBe(true);
    expect(sameLeg(a, b)).toBe(false);
  });
});
