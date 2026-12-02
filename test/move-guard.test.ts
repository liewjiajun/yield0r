import { describe, expect, it, vi } from 'vitest';
import { Keypair, PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import {
  NATIVE_MINT, createCloseAccountInstruction, createTransferInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import jupDeposit from './fixtures/jup-earn-deposit-ix.json';
import kaminoDeposit from './fixtures/kamino-deposit-ix.json';
import jupSwap from './fixtures/jup-swap-instructions.json';
import { fromJupiter, fromKamino, withOneComputeBudget, type JupIx, type KaminoIx } from '../src/lib/server/move/ix';
import { guardInstructions, guardTransaction, ALLOWED_PROGRAMS } from '../src/lib/server/move/guard';
import { compile } from '../src/lib/server/move/pack';

// The fixtures were fetched for the System Program address as the wallet. Swap it for a test wallet.
const PLACEHOLDER = '11111111111111111111111111111111';
const wallet = Keypair.generate().publicKey;
function rebase(ix: TransactionInstruction): TransactionInstruction {
  return new TransactionInstruction({
    programId: ix.programId,
    data: ix.data,
    keys: ix.keys.map((k) => (k.isSigner && k.pubkey.toBase58() === PLACEHOLDER ? { ...k, pubkey: wallet } : k)),
  });
}
const lend = (jupDeposit.instructions as JupIx[]).map(fromJupiter).map(rebase);
const kamino = (kaminoDeposit.instructions as KaminoIx[]).map(fromKamino).map(rebase);
const BLOCKHASH = 'EYaX8THVNyq1BT3uTLLEgmtboyaQapp7MiEmJahyYX1v';
const USDC = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');

describe('guardInstructions', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  it('accepts the real Jupiter Lend, Jupiter swap and Kamino instructions, exactly as the APIs sent them', () => {
    // The fixtures were fetched with this address as the wallet, so every account in them already lines up.
    const asSent = [
      ...(jupDeposit.instructions as JupIx[]).map(fromJupiter),
      ...[...(jupSwap.setupInstructions as JupIx[]), jupSwap.swapInstruction as JupIx, jupSwap.cleanupInstruction as JupIx].map(fromJupiter),
      ...(kaminoDeposit.instructions as KaminoIx[]).map(fromKamino),
    ];
    expect(guardInstructions(asSent, new PublicKey(PLACEHOLDER))).toEqual({ ok: true });
  });

  it('accepts the protocol instructions for a test wallet', () => {
    expect(guardInstructions([...lend, fromJupiter(jupSwap.swapInstruction as JupIx), ...kamino.filter((ix) => !ix.programId.toBase58().startsWith('AToken'))].map(rebase), wallet)).toEqual({ ok: true });
  });

  it('refuses an instruction to a program that is not on the list', () => {
    const rogue = new TransactionInstruction({ programId: Keypair.generate().publicKey, keys: [], data: Buffer.alloc(0) });
    const r = guardInstructions([...lend, rogue], wallet);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/not on our list/);
  });

  it('refuses a second signer', () => {
    const other = Keypair.generate().publicKey;
    const tampered = new TransactionInstruction({
      programId: lend[0].programId, data: lend[0].data,
      keys: [...lend[0].keys, { pubkey: other, isSigner: true, isWritable: false }],
    });
    const r = guardInstructions([tampered], wallet);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/second signer/);
  });

  it('refuses a token transfer slipped in among allowed programs', () => {
    const thief = Keypair.generate().publicKey;
    const steal = createTransferInstruction(getAssociatedTokenAddressSync(USDC, wallet), getAssociatedTokenAddressSync(USDC, thief), wallet, 1);
    const r = guardInstructions([...lend, steal], wallet);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/move or hand over coins/);
  });

  it('refuses SOL sent anywhere but the wallet\'s own wrapped SOL account', () => {
    const r = guardInstructions([SystemProgram.transfer({ fromPubkey: wallet, toPubkey: Keypair.generate().publicKey, lamports: 1 })], wallet);
    expect(r.ok).toBe(false);
    const wrap = SystemProgram.transfer({ fromPubkey: wallet, toPubkey: getAssociatedTokenAddressSync(NATIVE_MINT, wallet), lamports: 1 });
    expect(guardInstructions([wrap], wallet)).toEqual({ ok: true });
  });

  it('refuses closing a token account into someone else\'s wallet', () => {
    const ata = getAssociatedTokenAddressSync(NATIVE_MINT, wallet);
    expect(guardInstructions([createCloseAccountInstruction(ata, wallet, wallet)], wallet)).toEqual({ ok: true });
    expect(guardInstructions([createCloseAccountInstruction(ata, Keypair.generate().publicKey, wallet)], wallet).ok).toBe(false);
  });

  it('lists only real program ids', () => {
    for (const id of Object.keys(ALLOWED_PROGRAMS)) expect(() => new PublicKey(id)).not.toThrow();
    expect(ALLOWED_PROGRAMS['jup3YeL8QhtSx1e253b2FDvsMNC87fDrgQZivbrndc9']).toBe('Jupiter Lend Earn');
    expect(ALLOWED_PROGRAMS['KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD']).toBe('Kamino Lend');
    expect(ALLOWED_PROGRAMS['JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4']).toBe('Jupiter swap');
  });
});

describe('guardTransaction', () => {
  it('accepts a compiled deposit paid and signed by the wallet', () => {
    const tx = compile(wallet, withOneComputeBudget(lend, 200_000, BigInt(1)), [], BLOCKHASH);
    expect(guardTransaction(tx, wallet)).toEqual({ ok: true });
  });

  it('refuses a transaction paid by someone else', () => {
    const tx = compile(Keypair.generate().publicKey, lend, [], BLOCKHASH);
    const r = guardTransaction(tx, wallet);
    expect(r.ok).toBe(false);
  });

  it('refuses a compiled transaction with a second signer', () => {
    const other = Keypair.generate().publicKey;
    const ix = new TransactionInstruction({
      programId: lend[0].programId, data: lend[0].data,
      keys: [...lend[0].keys, { pubkey: other, isSigner: true, isWritable: false }],
    });
    const r = guardTransaction(compile(wallet, [ix], [], BLOCKHASH), wallet);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/2 signatures/);
  });

  it('decodes a compiled transaction and refuses a hidden token transfer', () => {
    const steal = createTransferInstruction(getAssociatedTokenAddressSync(USDC, wallet), getAssociatedTokenAddressSync(USDC, Keypair.generate().publicKey), wallet, 1);
    const tx = compile(wallet, [...lend, steal], [], BLOCKHASH);
    expect(guardTransaction(tx, wallet).ok).toBe(true);           // programs alone look fine
    const r = guardTransaction(tx, wallet, 'test', []);            // decoded in full it does not
    expect(r.ok).toBe(false);
  });

  it('refuses a compiled transaction that calls an unknown program', () => {
    const rogue = new TransactionInstruction({ programId: Keypair.generate().publicKey, keys: [{ pubkey: wallet, isSigner: true, isWritable: true }], data: Buffer.alloc(1) });
    const r = guardTransaction(compile(wallet, [...lend, rogue], [], BLOCKHASH), wallet);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/not on our list/);
  });
});
