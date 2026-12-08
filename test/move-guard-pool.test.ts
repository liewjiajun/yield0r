// The guard's rule for Raydium pools: add or remove only, signed by the wallet, coins only to the wallet's own accounts.
import { describe, expect, it, vi } from 'vitest';
import { Buffer } from 'node:buffer';
import { Keypair, TransactionInstruction } from '@solana/web3.js';
import keysFixture from './fixtures/raydium-pool-keys.json';
import infoFixture from './fixtures/raydium-pool-info.json';
import { guardInstructions } from '../src/lib/server/move/guard';
import { ADD_SLOTS, REMOVE_SLOTS, addLiquidityIx, removeLiquidityIx, type PoolKeys } from '../src/lib/server/move/raydium';
import { poolFrom, type PoolInfo } from '../src/lib/server/move/raydiumPool';
import { userAccounts } from '../src/lib/server/move/poolParts';

vi.spyOn(console, 'warn').mockImplementation(() => {});
const keys = keysFixture.data[0] as unknown as PoolKeys;
const pool = poolFrom(keys, infoFixture.data.find((p) => p.id === keys.id) as unknown as PoolInfo);
const wallet = Keypair.generate().publicKey;
const own = userAccounts(wallet, pool);
const add = addLiquidityIx(keys, own, { maxA: BigInt(1), maxB: BigInt(1), fixed: 'b', otherMin: BigInt(1) });
const remove = removeLiquidityIx(keys, own, { lp: BigInt(1), minA: BigInt(1), minB: BigInt(1) });

function withKey(ix: TransactionInstruction, slot: number, pubkey = Keypair.generate().publicKey, signer?: boolean): TransactionInstruction {
  const k = ix.keys.map((m, i) => (i === slot ? { ...m, pubkey, ...(signer === undefined ? {} : { isSigner: signer }) } : m));
  return new TransactionInstruction({ programId: ix.programId, keys: k, data: ix.data });
}
const check = (ix: TransactionInstruction) => guardInstructions([ix], wallet);

describe('guard: Raydium standard pool', () => {
  it('accepts an add and a remove that use only the wallet\'s own accounts', () => {
    expect(check(add)).toEqual({ ok: true });
    expect(check(remove)).toEqual({ ok: true });
  });

  it('refuses a foreign account in every user token slot', () => {
    for (const [ix, slots] of [[add, ADD_SLOTS], [remove, REMOVE_SLOTS]] as const) {
      for (const s of [slots.userA, slots.userB]) {
        expect(check(withKey(ix, s))).toMatchObject({ ok: false, reason: expect.stringMatching(/not the wallet's own/) });
      }
      expect(check(withKey(ix, slots.userLp))).toMatchObject({ ok: false, reason: expect.stringMatching(/pool share account that is not the wallet's own/) });
    }
  });

  it('refuses the wallet\'s own account for a coin outside the registry', () => {
    const stranger = userAccounts(wallet, { ...pool, a: { ...pool.a, mint: Keypair.generate().publicKey.toBase58() } }).a;
    expect(check(withKey(add, ADD_SLOTS.userA, stranger))).toMatchObject({ ok: false });
  });

  it('refuses another signer, or a wallet slot that is not signing', () => {
    expect(check(withKey(add, ADD_SLOTS.owner, Keypair.generate().publicKey, true))).toMatchObject({ ok: false, reason: expect.stringMatching(/second signer/) });
    expect(check(withKey(remove, REMOVE_SLOTS.owner, wallet, false))).toMatchObject({ ok: false, reason: expect.stringMatching(/not signed by the wallet/) });
  });

  it('refuses any other instruction of the pool program, or a wrong size', () => {
    const swap = new TransactionInstruction({ programId: add.programId, keys: add.keys, data: Buffer.from([9, ...Buffer.alloc(16)]) });
    expect(check(swap)).toMatchObject({ ok: false, reason: expect.stringMatching(/other than add or remove/) });
    const long = new TransactionInstruction({ programId: add.programId, keys: add.keys, data: Buffer.concat([add.data, Buffer.alloc(1)]) });
    expect(check(long)).toMatchObject({ ok: false });
    const short = new TransactionInstruction({ programId: add.programId, keys: add.keys.slice(0, 13), data: add.data });
    expect(check(short)).toMatchObject({ ok: false, reason: expect.stringMatching(/unexpected list of accounts/) });
  });
});
