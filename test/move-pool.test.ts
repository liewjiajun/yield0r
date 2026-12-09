// Pool admission and pool sums, on Raydium's own samples and the SOL/USDC pool account as read from Solana.
import { describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import keysFixture from './fixtures/raydium-pool-keys.json';
import infoFixture from './fixtures/raydium-pool-info.json';
import state from './fixtures/raydium-pool-state.json';
import { admissionProblem, chainReserves, poolFrom, reservesAgree, stateKeys, type PoolInfo } from '../src/lib/server/move/raydiumPool';
import type { PoolKeys } from '../src/lib/server/move/raydium';
import {
  fitOneSide, fitTwoSides, lpFor, partnerNeeded, priceCheck, priceGapPct, removeOut, resizeSwap, shareUsd,
} from '../src/lib/server/move/poolMath';

const keys = keysFixture.data[0] as unknown as PoolKeys & { lookupTableAccount: string };
const info = infoFixture.data.find((p) => p.id === keys.id) as unknown as PoolInfo;
const onChain = stateKeys(Buffer.from(state.data, 'base64'));
const OWNER = state.owner;
const pool = poolFrom(keys, info);

describe('pool admission', () => {
  it('admits the SOL/USDC standard pool when Raydium and Solana agree', () => {
    expect(state.address).toBe(keys.id);
    expect(admissionProblem(keys, info, OWNER, onChain, keys.mintLp.address)).toBeNull();
    expect(pool.name).toBe('SOL/USDC');
    expect(pool.lookupTable).toBe(keys.lookupTableAccount);
  });

  it('refuses each thing that is wrong, with a plain sentence', () => {
    const no = (k: PoolKeys, i: PoolInfo, owner: string | null = OWNER, s = onChain, lp: string | null = keys.mintLp.address) => admissionProblem(k, i, owner, s, lp);
    expect(no(keys, { ...info, type: 'Concentrated' })).toMatch(/only moves money into and out of Raydium standard pools/);
    expect(no(keys, { ...info, programId: 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C' })).toMatch(/program yield0r does not build for/);
    expect(no(keys, { ...info, pooltype: ['StablePool'] })).toMatch(/stable pool/);
    expect(no(keys, info, null)).toMatch(/not owned by Raydium/);
    expect(no(keys, info, OWNER, onChain, keys.mintA.address)).toMatch(/share coin named in the move is not this pool/);
    expect(no({ ...keys, mintB: { ...keys.mintB, address: keys.id } }, info)).toMatch(/does not track/);
    expect(no({ ...keys, mintB: { ...keys.mintB, programId: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb' } }, info)).toMatch(/newer token program/);
    expect(no({ ...keys, vault: { A: keys.vault.B, B: keys.vault.A } }, info)).toMatch(/does not match the pool on Solana/);
    expect(no(keys, info, OWNER, null)).toMatch(/does not match the pool on Solana/);
    expect(no(keys, { ...info, mintAmountA: 0 })).toMatch(/empty/);
  });
});

describe('price check', () => {
  const poolPrice = info.mintAmountB / info.mintAmountA;
  it('passes inside 1% and refuses outside it, saying how far', () => {
    expect(priceCheck(pool, poolPrice * 1.009, 1)).toBeNull();
    expect(priceGapPct(pool, poolPrice, 1)).toBeCloseTo(0, 4);
    expect(priceCheck(pool, poolPrice * 1.02, 1)).toBe('This pool\'s price is 1.96% away from the market price, so adding to it now would lose money.');
    expect(priceCheck(pool, poolPrice, null)).toMatch(/market price for SOL or USDC is missing/);
  });
});

describe('pool sums', () => {
  const usdc = BigInt(1_000_000);
  it('needs the partner at the pool ratio, rounded up', () => {
    const sol = partnerNeeded(pool, 'b', usdc);
    expect(sol * pool.reserveB >= usdc * pool.reserveA).toBe(true);
    expect((sol - BigInt(1)) * pool.reserveB < usdc * pool.reserveA).toBe(true);
  });

  it('mints shares in proportion to the exact side, and takes them out in proportion', () => {
    const lp = lpFor(pool, 'b', usdc);
    expect(lp).toBe((usdc * pool.lpSupply) / pool.reserveB);
    const out = removeOut(pool, lp, 50);
    expect(Number(out.b)).toBeGreaterThan(999_000);
    expect(out.minB).toBe((out.b * BigInt(9950)) / BigInt(10000));
    expect(shareUsd(pool, lp, poolPrice(), 1)).toBeCloseTo(2, 2);
  });

  it('fits one side only when the partner plus 0.5% is left, and resizes the swap so it fits', () => {
    const sol = partnerNeeded(pool, 'b', usdc);
    expect(fitOneSide(pool, 'b', usdc, sol, 50)).toBeNull();
    const f = fitOneSide(pool, 'b', usdc, (sol * BigInt(1006)) / BigInt(1000), 50)!;
    expect(f).toMatchObject({ exactSide: 'b', exact: usdc, partnerNeed: sol });
    expect(f.partnerMin).toBe((sol * BigInt(9950)) / BigInt(10000));
    // Swap 2 USDC worth of SOL out of 2.02; it gave 1 USDC, needing `sol` more. Resized, swap plus partner fits.
    const total = sol * BigInt(2);
    const s = resizeSwap(total, sol, sol);
    expect(s + (s * BigInt(1005)) / BigInt(1000) <= total).toBe(true);
    // It stops 0.1% short of the exact fit, so a second quote that is a little worse still fits.
    const exact = (total * BigInt(10_000)) / BigInt(20_050);
    expect(s).toBe((exact * BigInt(9990)) / BigInt(10_000));
    expect(fitOneSide(pool, 'b', usdc, total - s, 50)).toBeNull();          // the first, too large, swap still does not fit
    const scaled = (usdc * s) / sol;                                         // what the smaller swap gives at the same rate
    expect(fitOneSide(pool, 'b', scaled, total - s, 50)).not.toBeNull();
  });

  it('with two swapped coins, fixes the side whose least needs no more of the other than its least', () => {
    const sol = partnerNeeded(pool, 'b', usdc);
    expect(fitTwoSides(pool, sol * BigInt(2), usdc, 50)).toMatchObject({ exactSide: 'b', exact: usdc });
    expect(fitTwoSides(pool, sol / BigInt(2), usdc, 50)).toMatchObject({ exactSide: 'a', exact: sol / BigInt(2) });
  });
});

function poolPrice(): number {
  return info.mintAmountB / info.mintAmountA;
}

describe('reserves read from Solana', () => {
  const data = Buffer.from(state.data, 'base64');
  const owedA = data.readBigUInt64LE(192);
  const owedB = data.readBigUInt64LE(200);

  it('takes what the pool owes Raydium off each vault and reads the share count from the pool state', () => {
    const r = chainReserves(data, pool.reserveA + owedA, pool.reserveB + owedB)!;
    expect(r.reserveA).toBe(pool.reserveA);
    expect(r.reserveB).toBe(pool.reserveB);
    expect(r.lpSupply).toBe(data.readBigUInt64LE(720));
    // The share count in the saved pool state is Raydium's lpAmount of the same day, within 0.5%.
    expect(Math.abs(Number(r.lpSupply) / Number(pool.lpSupply) - 1) * 100).toBeLessThan(0.5);
    expect(reservesAgree(r, pool)).toBe(true);
  });

  it('is unknown, never zero, when the state is cut short or a vault holds no more than is owed', () => {
    expect(chainReserves(data.subarray(0, 700), pool.reserveA, pool.reserveB)).toBeNull();
    expect(chainReserves(data, owedA, pool.reserveB)).toBeNull();
    expect(chainReserves(data, pool.reserveA, BigInt(0))).toBeNull();
  });

  const r = { reserveA: pool.reserveA, reserveB: pool.reserveB, lpSupply: pool.lpSupply };
  const times = (x: bigint, perMille: number) => (x * BigInt(perMille)) / BigInt(1000);

  it('accepts a pool that only traded since Raydium last looked: one reserve up, the other down', () => {
    expect(reservesAgree(r, pool)).toBe(true);
    // 10 Dec 2026: SOL moved 1.4% in four minutes, so each reserve sat about 0.7% from Raydium's figure.
    expect(reservesAgree({ ...r, reserveA: times(r.reserveA, 1007), reserveB: times(r.reserveB, 993) }, pool)).toBe(true);
    expect(reservesAgree({ ...r, reserveA: times(r.reserveA, 980), reserveB: times(r.reserveB, 1020) }, pool)).toBe(true);
    // From 4.5% down to 4.5% up on reserve A. The other side then moves at most 4.7% the other way, inside the 5% limit.
    for (let k = 955; k <= 1045; k += 6) {
      // A trade keeps reserve A times reserve B the same, whatever the price does.
      const b = (r.reserveA * r.reserveB) / times(r.reserveA, k);
      expect(reservesAgree({ ...r, reserveA: times(r.reserveA, k), reserveB: b }, pool), String(k)).toBe(true);
    }
  });

  it('refuses a pool whose size or share count is more than 0.5% from Raydium\'s', () => {
    expect(reservesAgree({ ...r, lpSupply: times(r.lpSupply, 1004) }, pool)).toBe(true);
    expect(reservesAgree({ ...r, lpSupply: times(r.lpSupply, 1006) }, pool)).toBe(false);
    expect(reservesAgree({ ...r, lpSupply: times(r.lpSupply, 994) }, pool)).toBe(false);
    // Both reserves 0.6% up is a bigger pool, not a trade.
    expect(reservesAgree({ ...r, reserveA: times(r.reserveA, 1006), reserveB: times(r.reserveB, 1006) }, pool)).toBe(false);
    expect(reservesAgree({ ...r, reserveA: times(r.reserveA, 994), reserveB: times(r.reserveB, 994) }, pool)).toBe(false);
    // One reserve alone 1.3% up moves the size by 0.65%.
    expect(reservesAgree({ ...r, reserveA: times(r.reserveA, 1013) }, pool)).toBe(false);
    expect(reservesAgree({ ...r, reserveB: times(r.reserveB, 987) }, pool)).toBe(false);
  });

  it('refuses one reserve more than 5% from Raydium\'s even when the size still matches, and never divides by nothing', () => {
    const a = times(r.reserveA, 1060);
    expect(reservesAgree({ ...r, reserveA: a, reserveB: (r.reserveA * r.reserveB) / a }, pool)).toBe(false);
    expect(reservesAgree(r, { ...pool, reserveA: BigInt(0) })).toBe(false);
    expect(reservesAgree(r, { ...pool, lpSupply: BigInt(0) })).toBe(false);
  });
});
