// split(): groups packed in order into as few transactions as fit, at most three, never cutting a group.
import { describe, expect, it } from 'vitest';
import { Keypair, TransactionInstruction } from '@solana/web3.js';
import { MAX_TX_BYTES, split, type Group } from '../src/lib/server/move/pack';

const payer = Keypair.generate().publicKey;
const BLOCKHASH = 'EYaX8THVNyq1BT3uTLLEgmtboyaQapp7MiEmJahyYX1v';
const program = Keypair.generate().publicKey;

/** A group whose one instruction carries `bytes` of data and `accounts` fresh accounts. */
function group(kind: Group['kind'], bytes: number, accounts = 2): Group {
  const keys = Array.from({ length: accounts }, () => ({ pubkey: Keypair.generate().publicKey, isSigner: false, isWritable: true }));
  return { kind, ixs: [new TransactionInstruction({ programId: program, keys, data: Buffer.alloc(bytes, 7) })], lookupTables: [] };
}
const kinds = (drafts: ReturnType<typeof split>) => drafts?.map((d) => d.groups.map((g) => g.kind));
const pack = (groups: Group[]) => split(payer, groups, new Map(), BLOCKHASH, BigInt(0));

describe('split', () => {
  it('keeps everything in one transaction when it fits', () => {
    expect(kinds(pack([group('withdraw', 100), group('swap', 100), group('deposit', 100)]))).toEqual([['withdraw', 'swap', 'deposit']]);
  });

  it('splits an old two transaction move right before the deposit, as it always has', () => {
    const d = pack([group('withdraw', 300), group('swap', 300), group('deposit', 700)]);
    expect(kinds(d)).toEqual([['withdraw', 'swap'], ['deposit']]);
    for (const x of d!) expect(x.bytes).toBeLessThanOrEqual(MAX_TX_BYTES);
  });

  it('splits a move with no deposit (lending to a staking coin) between its leave and its swap', () => {
    expect(kinds(pack([group('withdraw', 600), group('swap', 700)]))).toEqual([['withdraw'], ['swap']]);
  });

  it('uses three transactions when two cannot hold it, and never cuts a group', () => {
    const d = pack([group('withdraw', 700), group('swap', 700), group('deposit', 700)]);
    expect(kinds(d)).toEqual([['withdraw'], ['swap'], ['deposit']]);
    for (const x of d!) expect(x.bytes).toBeLessThanOrEqual(MAX_TX_BYTES);
  });

  it('packs a four group move into three, the first taking as much as fits', () => {
    const d = pack([group('withdraw', 300), group('swap', 300), group('swap', 800), group('deposit', 800)]);
    expect(kinds(d)).toEqual([['withdraw', 'swap'], ['swap'], ['deposit']]);
  });

  it('gives up when one group alone is too large, or when three are not enough', () => {
    expect(pack([group('withdraw', 100), group('swap', 1300)])).toBeNull();
    expect(pack([group('withdraw', 700), group('swap', 700), group('swap', 700), group('deposit', 700)])).toBeNull();
  });

  it('honours a lower ceiling on the number of transactions', () => {
    const g = [group('withdraw', 700), group('swap', 700), group('deposit', 700)];
    expect(split(payer, g, new Map(), BLOCKHASH, BigInt(0), 2)).toBeNull();
  });
});
