// Relay a transaction the wallet has already signed, and report on it. The server never signs.
import { Buffer } from 'node:buffer';
import { VersionedTransaction, type Connection } from '@solana/web3.js';
import bs58 from 'bs58';
import { withBackoff } from '../rpc';
import { JUP_LEND_EARN } from './jupiterLend';
import { JUP_SWAP } from './jupiterSwap';
import { KAMINO_LEND } from './kamino';
import { RAYDIUM_AMM_V4 } from './raydium';

const MOVE_PROGRAMS = new Set([JUP_LEND_EARN, JUP_SWAP, KAMINO_LEND, RAYDIUM_AMM_V4]);
import type { SendRequest, SendResponse, StatusResponse } from '../../types';

export const MAX_TX_BASE64 = 2000;

function plainSendError(msg: string): string {
  if (/blockhash not found|block height exceeded/i.test(msg)) return 'The transaction expired before it was sent. Make a new plan and sign again.';
  if (/insufficient funds|insufficient lamports/i.test(msg)) return 'The wallet does not have enough to cover this move and its fees.';
  if (/slippage|0x1771/i.test(msg)) return 'The price moved more than the slippage allows. Nothing moved. Make a new plan.';
  if (/signature verification|missing signature/i.test(msg)) return 'The transaction is not signed by the wallet.';
  return `Solana refused the transaction in its test run: ${msg.slice(0, 160)}`;
}

export async function sendSigned(body: SendRequest | null, conn: Connection): Promise<SendResponse> {
  const b64 = body && typeof body.transaction === 'string' ? body.transaction.trim() : '';
  if (!b64) return { ok: false, error: 'No transaction was sent.' };
  if (b64.length > MAX_TX_BASE64) return { ok: false, error: 'That transaction is too large to be one of ours.' };
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, error: 'The transaction is not valid base64.' };
  let raw: Buffer;
  let signature: string;
  try {
    raw = Buffer.from(b64, 'base64');
    const tx = VersionedTransaction.deserialize(raw);
    if (tx.signatures.length === 0 || tx.signatures.every((s) => s.every((x) => x === 0))) {
      return { ok: false, error: 'The transaction is not signed by the wallet.' };
    }
    signature = bs58.encode(tx.signatures[0]);
    // The server is not an open relay: one signer, and at least one instruction for a protocol a move uses.
    // Other programs are allowed in case a wallet adds instructions of its own when it signs. That has not
    // been seen or tested here: no real wallet has signed a yield0r move yet.
    const keys = tx.message.staticAccountKeys;
    const isMove = tx.message.compiledInstructions.some((ix) => MOVE_PROGRAMS.has(keys[ix.programIdIndex]?.toBase58() ?? ''));
    if (tx.message.header.numRequiredSignatures !== 1 || !isMove) {
      return { ok: false, error: 'That transaction is not a yield0r move, so it was not sent.' };
    }
  } catch {
    return { ok: false, error: 'That is not a Solana transaction.' };
  }
  try {
    const sent = await withBackoff(() => conn.sendRawTransaction(raw, { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 }));
    return { ok: true, signature: sent };
  } catch (e) {
    const logs = (e as { logs?: string[] }).logs;
    const msg = (e instanceof Error ? e.message : String(e)) + (logs ? `\n${logs.join('\n')}` : '');
    // A retry after a dropped answer finds its own first send: the transaction is on its way.
    if (/already been processed/i.test(msg)) return { ok: true, signature };
    return { ok: false, error: plainSendError(msg) };
  }
}

const SIG_RE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

type Status = Awaited<ReturnType<Connection['getSignatureStatuses']>>['value'][number];

function fromStatus(st: NonNullable<Status>): StatusResponse {
  if (st.err) return { status: 'failed', error: `It landed but failed on Solana, so nothing moved (${JSON.stringify(st.err).slice(0, 120)}).` };
  if (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized') return { status: 'confirmed' };
  return { status: 'pending' };
}

export async function txStatus(signature: string, lastValidBlockHeight: number | null, conn: Connection): Promise<StatusResponse> {
  if (!SIG_RE.test(signature)) return { status: 'failed', error: 'That is not a transaction signature.' };
  const res = await withBackoff(() => conn.getSignatureStatuses([signature], { searchTransactionHistory: false }));
  const st = res.value[0];
  if (st) return fromStatus(st);
  if (lastValidBlockHeight !== null) {
    const height = await withBackoff(() => conn.getBlockHeight('confirmed'));
    if (height > lastValidBlockHeight) {
      // Recent statuses are only kept for a while: look in the history once before calling it expired.
      const old = await withBackoff(() => conn.getSignatureStatuses([signature], { searchTransactionHistory: true }));
      if (old.value[0]) return fromStatus(old.value[0]);
      return { status: 'failed', error: 'It expired before it landed. Nothing moved.' };
    }
  }
  return { status: 'pending' };
}
