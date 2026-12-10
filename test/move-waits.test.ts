// Where the money waits between transactions, and the warning for moves of more than one transaction.
import { describe, expect, it } from 'vitest';
import { Keypair, TransactionInstruction } from '@solana/web3.js';
import type { Built } from '../src/lib/server/move/build';
import { split, type Group } from '../src/lib/server/move/pack';
import { manyTxWarning, nativeAfterFirst, rentMeasurable, tooLargeText, waitsAs } from '../src/lib/server/move/planParts';
import { atLeast } from '../src/lib/server/move/poolParts';

const payer = Keypair.generate().publicKey;
const program = Keypair.generate().publicKey;
const group = (kind: Group['kind'], bytes: number): Group => ({
  kind, lookupTables: [],
  ixs: [new TransactionInstruction({ programId: program, keys: [{ pubkey: Keypair.generate().publicKey, isSigner: false, isWritable: true }], data: Buffer.alloc(bytes) })],
});
function built(groups: Group[], after: string[], nativeAfter: bigint[], pool = false): Built {
  return {
    groups, labels: after.map(() => ''), inWhole: '1', outExpectedRaw: BigInt(1), outMinRaw: BigInt(1), swap: null, warnings: [],
    after, nativeAfter, ...(pool ? { pool: { lp: {} as never, leftover: [], inUsd: null, outUsd: null, leftUsd: null } } : {}),
  };
}
const drafts = (g: Group[]) => split(payer, g, new Map(), 'EYaX8THVNyq1BT3uTLLEgmtboyaQapp7MiEmJahyYX1v', BigInt(0))!;

describe('waitsAs', () => {
  it('has one entry per transaction, each where the money is after that transaction\'s last step', () => {
    const g = [group('withdraw', 700), group('swap', 700), group('deposit', 700)];
    const b = built(g, ['in your wallet as 5 USDC', 'in your wallet as at least 0.06 SOL', 'in Kamino Lend as 0.06 SOL'], [BigInt(0), BigInt(60), BigInt(0)]);
    const d = drafts(g);
    expect(waitsAs(b, d)).toEqual(['in your wallet as 5 USDC', 'in your wallet as at least 0.06 SOL', 'in Kamino Lend as 0.06 SOL']);
    expect(nativeAfterFirst(b, d)).toBe(BigInt(0));
    expect(manyTxWarning(b, d)).toBe('This maxx needs three transactions. Your wallet asks once. If the second one fails, your money waits in your wallet as 5 USDC. If the third one fails, it waits in your wallet as at least 0.06 SOL.');
  });

  it('is one entry naming the end for a move of one transaction, with no warning', () => {
    const g = [group('swap', 100), group('deposit', 100)];
    const b = built(g, ['in your wallet as at least 1 SOL', 'in Jupiter Lend as 1 SOL'], [BigInt(5), BigInt(0)]);
    expect(waitsAs(b, drafts(g))).toEqual(['in Jupiter Lend as 1 SOL']);
    expect(nativeAfterFirst(b, drafts(g))).toBe(BigInt(0));
    expect(manyTxWarning(b, drafts(g))).toBeNull();
  });

  it('names where the money really waits for two transactions, in a pool move or outside one', () => {
    const g = [group('withdraw', 300), group('swap', 300), group('deposit', 700)];
    const after = ['in your wallet as 5 USDC', 'in your wallet as at least 0.04 SOL and 2.5 USDC', 'in the SOL/USDC pool on Raydium as about 0.02 SOL-USDC'];
    const want = 'This maxx needs two transactions. Your wallet asks once. If the second one fails, your money waits in your wallet as at least 0.04 SOL and 2.5 USDC.';
    expect(manyTxWarning(built(g, after, [BigInt(0), BigInt(0), BigInt(0)]), drafts(g))).toBe(want);
    expect(manyTxWarning(built(g, after, [BigInt(0), BigInt(0), BigInt(0)], true), drafts(g))).toBe(want);
  });

  it('says the coin the money left as when the cut falls after the withdrawal, not the coin it was heading for', () => {
    const g = [group('withdraw', 700), group('swap', 800)];
    const after = ['in your wallet as 5 USDC', 'in your wallet as at least 0.06 JitoSOL'];
    expect(manyTxWarning(built(g, after, [BigInt(0), BigInt(0)]), drafts(g)))
      .toBe('This maxx needs two transactions. Your wallet asks once. If the second one fails, your money waits in your wallet as 5 USDC.');
  });

  it('says plainly when even three transactions are not enough, and lists coins for the wait', () => {
    expect(tooLargeText()).toBe('This maxx is too large to fit in three Solana transactions.');
    const c = (symbol: string, raw: number, decimals: number) => ({ mint: symbol, symbol, decimals, raw: BigInt(raw) });
    expect(atLeast([c('SOL', 82_600_000, 9), c('USDC', 5_000_000, 6)])).toBe('at least 0.0826 SOL and 5 USDC');
    expect(atLeast([c('SOL', 0, 9), c('USDC', 5_000_000, 6)])).toBe('at least 5 USDC');
  });
});

describe('rentMeasurable', () => {
  it('always measures rent outside pools, whatever the size', () => {
    expect(rentMeasurable(false, BigInt(-5_000_000_000_000))).toBe(true);
  });
  it('measures rent for a small pool move and not for one whose SOL estimate could hide it', () => {
    expect(rentMeasurable(true, BigInt(0))).toBe(true);
    expect(rentMeasurable(true, BigInt(2_500_000_000))).toBe(true);        // 2.5 SOL: 0.02% is 0.0005 SOL
    expect(rentMeasurable(true, BigInt(2_600_000_000))).toBe(false);
    expect(rentMeasurable(true, BigInt(-7_724_000_000_000))).toBe(false);  // the 7,724 SOL case, either direction
  });
});
