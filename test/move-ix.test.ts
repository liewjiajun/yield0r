import { describe, expect, it } from 'vitest';
import { ComputeBudgetProgram, PublicKey } from '@solana/web3.js';
import jupDeposit from './fixtures/jup-earn-deposit-ix.json';
import jupSwap from './fixtures/jup-swap-instructions.json';
import kaminoDeposit from './fixtures/kamino-deposit-ix.json';
import {
  fromJupiter, fromKamino, isComputeBudget, readComputeBudget, withOneComputeBudget, priorityFeeLamports,
  type JupIx, type KaminoIx,
} from '../src/lib/server/move/ix';

describe('fromJupiter', () => {
  it('converts the Jupiter Lend deposit fixture', () => {
    const raw = jupDeposit.instructions[0] as JupIx;
    const ix = fromJupiter(raw);
    expect(ix.programId.toBase58()).toBe('jup3YeL8QhtSx1e253b2FDvsMNC87fDrgQZivbrndc9');
    expect(ix.keys).toHaveLength(raw.accounts.length);
    expect(ix.keys[0]).toMatchObject({ isSigner: true, isWritable: true });
    expect(ix.keys[0].pubkey.toBase58()).toBe(raw.accounts[0].pubkey);
    expect(ix.keys[3]).toMatchObject({ isSigner: false, isWritable: false });
    expect(ix.data.toString('base64')).toBe(raw.data);
  });

  it('converts the swap instruction and its compute budget pair', () => {
    const swap = fromJupiter(jupSwap.swapInstruction as JupIx);
    expect(swap.programId.toBase58()).toBe('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4');
    const cb = (jupSwap.computeBudgetInstructions as JupIx[]).map(fromJupiter);
    expect(cb.every(isComputeBudget)).toBe(true);
    expect(readComputeBudget(cb[0])).toEqual({ limit: 1_400_000 });
    expect(readComputeBudget(cb[1])).toEqual({ microLamports: BigInt(20006) });
  });
});

describe('fromKamino', () => {
  const raws = kaminoDeposit.instructions as KaminoIx[];
  it('converts all nine first deposit instructions', () => {
    const ixs = raws.map(fromKamino);
    expect(ixs).toHaveLength(9);
    expect(ixs[0].programId.toBase58()).toBe('ComputeBudget111111111111111111111111111111');
    expect(readComputeBudget(ixs[0])).toEqual({ limit: 1_000_000 });
    expect(ixs[8].programId.toBase58()).toBe('KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD');
  });

  it('maps every role string to signer and writable flags', () => {
    const ix = fromKamino(raws[2]);
    expect(ix.keys.map((k) => [k.isSigner, k.isWritable])).toEqual([
      [false, true], [true, false], [true, true], [false, false],
    ]);
    expect(ix.data.toString('base64')).toBe(raws[2].data);
  });

  it('refuses a role it does not know', () => {
    const bad = { ...raws[1], accounts: [{ address: raws[1].accounts[0].address, role: 'SOMETHING' }] };
    expect(() => fromKamino(bad)).toThrow(/role/);
  });
});

describe('withOneComputeBudget', () => {
  it('keeps exactly one limit and one price', () => {
    const swapCb = (jupSwap.computeBudgetInstructions as JupIx[]).map(fromJupiter);
    const kam = (kaminoDeposit.instructions as KaminoIx[]).map(fromKamino);
    const out = withOneComputeBudget([...swapCb, fromJupiter(jupSwap.swapInstruction as JupIx), ...kam], 900_000, BigInt(1000));
    const budget = out.filter(isComputeBudget).map(readComputeBudget);
    expect(budget).toEqual([{ limit: 900_000 }, { microLamports: BigInt(1000) }]);
    expect(out).toHaveLength(2 + 1 + 8);
  });

  it('caps the limit at 1.4 million units', () => {
    const out = withOneComputeBudget([], 5_000_000, BigInt(1));
    expect(readComputeBudget(out[0])).toEqual({ limit: 1_400_000 });
    expect(out[0].programId.equals(ComputeBudgetProgram.programId)).toBe(true);
  });

  it('ignores other programs', () => {
    expect(readComputeBudget(fromJupiter(jupDeposit.instructions[0] as JupIx))).toBeNull();
    expect(new PublicKey(jupDeposit.instructions[0].programId)).toBeTruthy();
  });
});

describe('priorityFeeLamports', () => {
  it('rounds micro lamports up to whole lamports', () => {
    expect(priorityFeeLamports(1_400_000, BigInt(20006))).toBe(28009);
    expect(priorityFeeLamports(200_000, BigInt(1))).toBe(1);
    expect(priorityFeeLamports(200_000, BigInt(0))).toBe(0);
  });
});
