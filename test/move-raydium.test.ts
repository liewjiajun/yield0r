// The Raydium add and remove instructions, byte for byte and account for account, against Raydium's own samples.
// Expected data bytes were worked out separately with Python's struct.pack('<B' + 'Q' * n).
import { describe, expect, it } from 'vitest';
import { Keypair, PublicKey } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
import keysFixture from './fixtures/raydium-pool-keys.json';
import {
  ADD_SLOTS, REMOVE_SLOTS, RAYDIUM_AMM_V4, addLiquidityIx, removeLiquidityIx, type PoolKeys,
} from '../src/lib/server/move/raydium';

const keys = keysFixture.data[0] as unknown as PoolKeys;
const user = { a: Keypair.generate().publicKey, b: Keypair.generate().publicKey, lp: Keypair.generate().publicKey, owner: Keypair.generate().publicKey };
type Row = [string, boolean, boolean];   // [account, writable, signer]
const rows = (ix: ReturnType<typeof addLiquidityIx>): Row[] => ix.keys.map((k) => [k.pubkey.toBase58(), k.isWritable, k.isSigner]);
const k = (s: string) => s;

describe('add liquidity (tag 3)', () => {
  const ix = addLiquidityIx(keys, user, { maxA: BigInt(16_600_000), maxB: BigInt(1_000_000), fixed: 'b', otherMin: BigInt(16_517_000) });

  it('writes 33 bytes: tag, max A, max B, fixed side (1 = B), least of the other', () => {
    expect(ix.data.toString('hex')).toBe('03c04bfd000000000040420f000000000001000000000000008807fc0000000000');
    const a = addLiquidityIx(keys, user, { maxA: BigInt(1), maxB: BigInt(2), fixed: 'a', otherMin: BigInt(3) });
    expect(a.data.readBigUInt64LE(17)).toBe(BigInt(0));
  });

  it('calls the standard pool program with the accounts in the SDK order', () => {
    expect(ix.programId.toBase58()).toBe(RAYDIUM_AMM_V4);
    expect(rows(ix)).toEqual([
      [TOKEN_PROGRAM_ID.toBase58(), false, false],
      [k(keys.id), true, false],
      [k(keys.authority), false, false],
      [k(keys.openOrders), false, false],
      [k(keys.targetOrders), true, false],
      [k(keys.mintLp.address), true, false],
      [k(keys.vault.A), true, false],
      [k(keys.vault.B), true, false],
      [k(keys.marketId), false, false],
      [user.a.toBase58(), true, false],
      [user.b.toBase58(), true, false],
      [user.lp.toBase58(), true, false],
      [user.owner.toBase58(), false, true],
      [k(keys.marketEventQueue), false, false],
    ]);
    expect(ix.keys).toHaveLength(ADD_SLOTS.count);
    expect(ix.keys[ADD_SLOTS.owner].pubkey.equals(user.owner)).toBe(true);
  });
});

describe('remove liquidity (tag 4)', () => {
  const ix = removeLiquidityIx(keys, user, { lp: BigInt(10_426_389), minA: BigInt(16_500_000), minB: BigInt(990_000) });

  it('writes 25 bytes: tag, LP amount, least of A, least of B', () => {
    expect(ix.data.toString('hex')).toBe('0415189f000000000020c5fb0000000000301b0f0000000000');
  });

  it('calls the standard pool program with the accounts in the SDK order, the pool id three times', () => {
    expect(ix.programId.equals(new PublicKey(RAYDIUM_AMM_V4))).toBe(true);
    expect(rows(ix)).toEqual([
      [TOKEN_PROGRAM_ID.toBase58(), false, false],
      [k(keys.id), true, false],
      [k(keys.authority), false, false],
      [k(keys.openOrders), true, false],
      [k(keys.targetOrders), true, false],
      [k(keys.mintLp.address), true, false],
      [k(keys.vault.A), true, false],
      [k(keys.vault.B), true, false],
      [k(keys.id), true, false],
      [k(keys.id), true, false],
      [k(keys.marketProgramId), false, false],
      [k(keys.marketId), true, false],
      [k(keys.marketBaseVault), true, false],
      [k(keys.marketQuoteVault), true, false],
      [k(keys.marketAuthority), false, false],
      [user.lp.toBase58(), true, false],
      [user.a.toBase58(), true, false],
      [user.b.toBase58(), true, false],
      [user.owner.toBase58(), false, true],
      [k(keys.marketEventQueue), true, false],
      [k(keys.marketBids), true, false],
      [k(keys.marketAsks), true, false],
    ]);
    expect(ix.keys).toHaveLength(REMOVE_SLOTS.count);
    expect(ix.keys[REMOVE_SLOTS.userLp].pubkey.equals(user.lp)).toBe(true);
  });
});
