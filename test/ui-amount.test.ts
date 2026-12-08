// The amount box: what the user types, checked in BigInt, Half that never rounds up, and when Update is on.
import { describe, expect, it } from 'vitest';
import type { Holding } from '../src/lib/types';
import { halfAmount, maxAmount, parseAmount, sameAmount, SOL_KEEP } from '../src/lib/client/amount';
import { T } from '../src/lib/client/mock';
import { MOCK_PORTFOLIO } from '../src/lib/client/mock-wallet';
import { amountCheck, plannedAmount } from '../src/components/move/AmountBox';

const [usdcIdle, solIdle, kaminoUsdc] = MOCK_PORTFOLIO.holdings;
const hold = (over: Partial<Holding>): Holding => ({ ...usdcIdle, ...over });
const jlUsdc = hold({ protocol: 'jupiter-lend', amount: '28519.42' });
const walletSol = hold({ token: T.SOL, amount: '0.42', protocol: 'wallet' });
const bonk = hold({ token: { ...T.SOL, symbol: 'BIG', mint: 'BigCoin1111111111111111111111111111111111111', decimals: 9 }, amount: '123456789012345.123456789' });

describe('parseAmount', () => {
  it.each([
    ['5', '5'], [' 5 ', '5'], ['1,000', '1000'], ['1 000.5', '1000.5'], ['0.000001', '0.000001'], ['.5', '0.5'], ['5.', '5'],
    ['28,519.41', '28519.41'], ['0005', '5'], ['12.500000', '12.5'],
  ])('reads %j as %j', (text, amount) => {
    expect(parseAmount(text, jlUsdc)).toEqual({ ok: true, amount });
  });

  it.each(['', 'abc', '5 USDC', '-5', '1e3', '5..1', '$5', '½', '0x10', 'Infinity', 'NaN'])('asks for a number for %j', (text) => {
    expect(parseAmount(text, jlUsdc)).toEqual({ ok: false, error: 'Type an amount, for example 5.' });
  });

  it.each(['0', '0.0', '.000000', '0,000'])('refuses zero: %j', (text) => {
    expect(parseAmount(text, jlUsdc)).toEqual({ ok: false, error: 'The amount must be above zero.' });
  });

  it('names the decimal places a coin has', () => {
    expect(parseAmount('1.0000001', jlUsdc)).toEqual({ ok: false, error: 'USDC has 6 decimal places.' });
    expect(parseAmount('0.0000000001', walletSol)).toEqual({ ok: false, error: 'SOL has 9 decimal places.' });
  });

  it('says what you have and where when the amount is more', () => {
    expect(parseAmount('28519.43', jlUsdc)).toEqual({ ok: false, error: 'You have 28,519.42 USDC in Jupiter Lend.' });
    expect(parseAmount('2,000', kaminoUsdc)).toEqual({ ok: false, error: 'You have 1,735 USDC in Kamino Lend.' });
    expect(parseAmount('1251', usdcIdle)).toEqual({ ok: false, error: 'You have 1,250.5 USDC in your wallet.' });
  });

  it('gives "max" for exactly the most that can move, however it is written', () => {
    expect(parseAmount('28519.42', jlUsdc)).toEqual({ ok: true, amount: 'max' });
    expect(parseAmount('28,519.420000', jlUsdc)).toEqual({ ok: true, amount: 'max' });
    expect(parseAmount(maxAmount(walletSol), walletSol)).toEqual({ ok: true, amount: 'max' });
  });

  it('keeps 0.02 SOL in the wallet', () => {
    expect(SOL_KEEP).toBe('0.02');
    expect(maxAmount(walletSol)).toBe('0.4');
    expect(parseAmount('0.41', walletSol)).toEqual({ ok: false, error: 'Only 0.4 SOL can move. 0.02 SOL stays behind to pay fees.' });
    expect(parseAmount('0.42', walletSol).ok).toBe(false);
    expect(parseAmount('0.39', walletSol)).toEqual({ ok: true, amount: '0.39' });
    expect(maxAmount(hold({ token: T.SOL, amount: '0.01' }))).toBe('0');
    expect(parseAmount('0.001', hold({ token: T.SOL, amount: '0.01' })).ok).toBe(false);
    // SOL lent out or a staking coin does not keep anything back.
    expect(maxAmount({ ...walletSol, protocol: 'jupiter-lend' })).toBe('0.42');
    expect(maxAmount(solIdle)).toBe('12.82');
  });

  it('stays exact for a 9 decimal coin with a huge balance', () => {
    expect(maxAmount(bonk)).toBe('123456789012345.123456789');
    expect(parseAmount('123,456,789,012,345.123456789', bonk)).toEqual({ ok: true, amount: 'max' });
    expect(parseAmount('123456789012345.123456788', bonk)).toEqual({ ok: true, amount: '123456789012345.123456788' });
    expect(parseAmount('123456789012345.12345679', bonk).ok).toBe(false);
    expect(halfAmount(bonk)).toBe('61728394506172.561728394');
  });

  it('never shows an unknown holding as 0', () => {
    const odd = hold({ amount: 'unknown' });
    expect(maxAmount(odd)).toBe('');
    expect(halfAmount(odd)).toBe('');
    expect(parseAmount('5', odd)).toEqual({ ok: false, error: 'yield0r does not know how much USDC you have.' });
  });
});

describe('halfAmount', () => {
  it.each([
    ['1', 6, '0.5'], ['0.000001', 6, '0'], ['0.000003', 6, '0.000001'], ['1735', 6, '867.5'], ['0.000000003', 9, '0.000000001'],
    ['7', 0, '3'], ['28519.42', 6, '14259.71'], ['1250.5', 6, '625.25'], ['0.333333', 6, '0.166666'],
  ])('half of %s with %i decimals is %s, cut not rounded up', (amount, decimals, half) => {
    const h = hold({ amount, token: { ...T.USDC, decimals } });
    expect(halfAmount(h)).toBe(half);
  });

  it('is never more than half, over many amounts', () => {
    for (let i = 1; i < 2000; i += 7) {
      const h = hold({ amount: (i / 1_000_000).toFixed(6) });
      const half = Number(halfAmount(h));
      expect(half * 2).toBeLessThanOrEqual(Number(maxAmount(h)) + 1e-12);
      expect(parseAmount(halfAmount(h), h).ok || half === 0).toBe(true);
    }
  });

  it('halves what can move for wallet SOL, not the whole balance', () => {
    expect(halfAmount(walletSol)).toBe('0.2');
  });
});

describe('the Update button', () => {
  it('is off until the amount is valid and differs from the plan', () => {
    expect(amountCheck('1735', kaminoUsdc, '1735')).toEqual({ amount: null, error: null });
    expect(amountCheck('1,735', kaminoUsdc, 'max')).toEqual({ amount: null, error: null });
    expect(amountCheck('500', kaminoUsdc, '1735')).toEqual({ amount: '500', error: null });
    expect(amountCheck('1735', kaminoUsdc, '500')).toEqual({ amount: 'max', error: null });
    expect(amountCheck('2000', kaminoUsdc, '500')).toEqual({ amount: null, error: 'You have 1,735 USDC in Kamino Lend.' });
    expect(sameAmount('max', '1735', kaminoUsdc)).toBe(true);
  });

  it('starts at the plan amount, else the amount asked for, else the most that can move', () => {
    expect(plannedAmount(kaminoUsdc, '500', 'max')).toBe('500');
    expect(plannedAmount(kaminoUsdc, undefined, '5')).toBe('5');
    expect(plannedAmount(walletSol, undefined, 'max')).toBe('0.4');
  });
});

describe('asking for everything again is not a new amount', () => {
  // Interest lands between the wallet reading and the plan, so a plan for everything shows a hair more than Max fills in.
  const live = '28519.960045';
  it('keeps Update off when Max is pressed on a plan that already takes everything', () => {
    expect(maxAmount(jlUsdc)).toBe('28519.42');
    expect(amountCheck(maxAmount(jlUsdc), jlUsdc, live, 'max')).toEqual({ amount: null, error: null });
  });
  it('still offers Max after a smaller amount was planned, and a smaller amount after Max', () => {
    expect(amountCheck(maxAmount(jlUsdc), jlUsdc, '5', '5')).toEqual({ amount: 'max', error: null });
    expect(amountCheck('5', jlUsdc, live, 'max')).toEqual({ amount: '5', error: null });
  });
  it('treats the same typed amount as nothing new, however it is written', () => {
    expect(amountCheck('5.0', jlUsdc, '5', '5')).toEqual({ amount: null, error: null });
    expect(amountCheck('2,000.50', jlUsdc, '2000.5', '2000.5')).toEqual({ amount: null, error: null });
  });
  it('without the asked amount behaves as before', () => {
    expect(amountCheck(maxAmount(jlUsdc), jlUsdc, live)).toEqual({ amount: 'max', error: null });
  });
});

