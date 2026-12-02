import { describe, expect, it, vi } from 'vitest';
import { Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction, type Connection } from '@solana/web3.js';
import { JUP_LEND_EARN } from '../src/lib/server/move/jupiterLend';
import { sendSigned, txStatus, MAX_TX_BASE64 } from '../src/lib/server/move/send';

// No real keys anywhere: a throwaway keypair signs, and the connection is a mock. Nothing here reaches a network.
const kp = Keypair.generate();
/** A stand-in for a protocol instruction: the Jupiter Lend program id with no real accounts or data. */
const lendIx = () => new TransactionInstruction({ programId: new PublicKey(JUP_LEND_EARN), keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: true }], data: Buffer.alloc(8) });
const BLOCKHASH = 'EYaX8THVNyq1BT3uTLLEgmtboyaQapp7MiEmJahyYX1v';
function tx(sign: boolean): string {
  const msg = new TransactionMessage({
    payerKey: kp.publicKey, recentBlockhash: BLOCKHASH,
    instructions: [lendIx()],
  }).compileToV0Message();
  const t = new VersionedTransaction(msg);
  if (sign) t.sign([kp]);
  return Buffer.from(t.serialize()).toString('base64');
}
const SIG = '5'.repeat(88);

function mockConn(over: Partial<Record<keyof Connection, unknown>>): Connection {
  return over as unknown as Connection;
}

describe('sendSigned', () => {
  it('sends with preflight on and returns the signature', async () => {
    const sendRawTransaction = vi.fn().mockResolvedValue(SIG);
    const r = await sendSigned({ transaction: tx(true) }, mockConn({ sendRawTransaction }));
    expect(r).toEqual({ ok: true, signature: SIG });
    expect(sendRawTransaction.mock.calls[0][1]).toMatchObject({ skipPreflight: false });
  });

  it('refuses anything over 2,000 characters without calling the RPC', async () => {
    const sendRawTransaction = vi.fn();
    const r = await sendSigned({ transaction: 'A'.repeat(MAX_TX_BASE64 + 1) }, mockConn({ sendRawTransaction }));
    expect(r.ok).toBe(false);
    expect(sendRawTransaction).not.toHaveBeenCalled();
  });

  it('refuses junk and an unsigned transaction', async () => {
    const sendRawTransaction = vi.fn();
    expect((await sendSigned({ transaction: 'not base64!' }, mockConn({ sendRawTransaction }))).ok).toBe(false);
    expect((await sendSigned({ transaction: 'AAAA' }, mockConn({ sendRawTransaction }))).ok).toBe(false);
    const unsigned = await sendSigned({ transaction: tx(false) }, mockConn({ sendRawTransaction }));
    expect(unsigned.error).toMatch(/not signed/);
    expect(sendRawTransaction).not.toHaveBeenCalled();
  });

  it('does not relay a signed transaction that is not a move, and allows instructions a wallet adds', async () => {
    const signed = (ixs: TransactionInstruction[]) => {
      const t = new VersionedTransaction(new TransactionMessage({ payerKey: kp.publicKey, recentBlockhash: BLOCKHASH, instructions: ixs }).compileToV0Message());
      t.sign([kp]);
      return Buffer.from(t.serialize()).toString('base64');
    };
    const extra = new TransactionInstruction({ programId: Keypair.generate().publicKey, keys: [], data: Buffer.alloc(1) });
    const sendRawTransaction = vi.fn().mockResolvedValue(SIG);
    const plain = await sendSigned({ transaction: signed([SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: kp.publicKey, lamports: 1 })]) }, mockConn({ sendRawTransaction }));
    expect(plain).toEqual({ ok: false, error: 'That transaction is not a yield0r move, so it was not sent.' });
    expect((await sendSigned({ transaction: signed([extra]) }, mockConn({ sendRawTransaction }))).ok).toBe(false);
    expect(sendRawTransaction).not.toHaveBeenCalled();
    expect((await sendSigned({ transaction: signed([lendIx(), extra]) }, mockConn({ sendRawTransaction }))).ok).toBe(true);
    expect(sendRawTransaction).toHaveBeenCalledTimes(1);
  });

  it('counts a resend that finds its own first send as sent, with the signature', async () => {
    const t = tx(true);
    const r = await sendSigned({ transaction: t }, mockConn({ sendRawTransaction: vi.fn().mockRejectedValue(new Error('This transaction has already been processed')) }));
    expect(r.ok).toBe(true);
    expect(r.signature).toMatch(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/);
  });

  it('turns a preflight failure into a plain sentence', async () => {
    const err = Object.assign(new Error('Transaction simulation failed: Error processing Instruction 2: custom program error: 0x1771'), { logs: ['Program log: slippage'] });
    const r = await sendSigned({ transaction: tx(true) }, mockConn({ sendRawTransaction: vi.fn().mockRejectedValue(err) }));
    expect(r).toEqual({ ok: false, error: 'The price moved more than the slippage allows. Nothing moved. Make a new plan.' });
    const old = await sendSigned({ transaction: tx(true) }, mockConn({ sendRawTransaction: vi.fn().mockRejectedValue(new Error('Blockhash not found')) }));
    expect(old.error).toMatch(/expired/);
  });
});

describe('txStatus', () => {
  const status = (v: unknown) => vi.fn().mockResolvedValue({ context: { slot: 1 }, value: [v] });

  it('is confirmed once the cluster confirms it', async () => {
    const c = mockConn({ getSignatureStatuses: status({ err: null, confirmationStatus: 'confirmed' }) });
    expect(await txStatus(SIG, 100, c)).toEqual({ status: 'confirmed' });
  });

  it('is failed with the reason when it landed with an error', async () => {
    const c = mockConn({ getSignatureStatuses: status({ err: { InstructionError: [2, { Custom: 6001 }] }, confirmationStatus: 'confirmed' }) });
    const r = await txStatus(SIG, 100, c);
    expect(r.status).toBe('failed');
    expect(r.error).toMatch(/nothing moved/);
  });

  it('is pending while unknown and the blockhash is still valid', async () => {
    const c = mockConn({ getSignatureStatuses: status(null), getBlockHeight: vi.fn().mockResolvedValue(99) });
    expect(await txStatus(SIG, 100, c)).toEqual({ status: 'pending' });
  });

  it('is failed and expired once the block height has passed and it is still unknown', async () => {
    const c = mockConn({ getSignatureStatuses: status(null), getBlockHeight: vi.fn().mockResolvedValue(101) });
    expect(await txStatus(SIG, 100, c)).toEqual({ status: 'failed', error: 'It expired before it landed. Nothing moved.' });
  });

  it('refuses something that is not a signature', async () => {
    expect((await txStatus('abc', 1, mockConn({}))).status).toBe('failed');
  });
});
