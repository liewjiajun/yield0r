// Jupiter Lend Earn: deposit and withdraw instructions, and a wallet's position in a vault.
// Docs: https://developers.jup.ag/docs/lend/earn/api (amount is in the smallest unit of the asset).
import { PublicKey, type TransactionInstruction } from '@solana/web3.js';
import {
  TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { callJson, JUP_BASE } from './http';
import { fromJupiter, type JupIx } from './ix';

/** Jupiter Lend Earn program, from https://developers.jup.ag/docs/lend/program-addresses */
export const JUP_LEND_EARN = 'jup3YeL8QhtSx1e253b2FDvsMNC87fDrgQZivbrndc9';

/**
 * Account positions in the Earn instructions, from DepositParams and WithdrawParams in
 * https://developers.jup.ag/docs/lend/earn/cpi. The receiving token account must already exist:
 * the program fails with AccountNotInitialized otherwise, and the API does not add a step to open it.
 */
const RECIPIENT = 2;
const DEPOSIT_RECEIPT_MINT = 6;     // f_token_mint: the jlToken
const WITHDRAW_ASSET_MINT = 5;      // mint: the underlying coin

interface IxResponse { instructions?: JupIx[] }

/**
 * Open the wallet's token account that an instruction pays into, if it is the wallet's standard one.
 * Returns null when the account named is not the derived address, so nothing unexpected is created.
 */
export function openRecipient(ix: TransactionInstruction, wallet: PublicKey, mintIndex: number): TransactionInstruction | null {
  const account = ix.keys[RECIPIENT]?.pubkey;
  const mint = ix.keys[mintIndex]?.pubkey;
  if (!account || !mint) return null;
  for (const program of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
    if (getAssociatedTokenAddressSync(mint, wallet, false, program).equals(account)) {
      return createAssociatedTokenAccountIdempotentInstruction(wallet, account, wallet, mint, program);
    }
  }
  return null;
}

async function earnIxs(kind: 'deposit' | 'withdraw', asset: string, amountRaw: bigint, signer: string): Promise<TransactionInstruction[]> {
  const res = await callJson<IxResponse>(`${JUP_BASE}/lend/v1/earn/${kind}-instructions`, {
    body: { asset, amount: amountRaw.toString(), signer },
  });
  const list = (res.instructions ?? []).map(fromJupiter);
  if (list.length === 0) throw new Error(`Jupiter Lend returned no ${kind} instruction.`);
  const wallet = new PublicKey(signer);
  const out: TransactionInstruction[] = [];
  for (const ix of list) {
    if (ix.programId.toBase58() === JUP_LEND_EARN) {
      const open = openRecipient(ix, wallet, kind === 'deposit' ? DEPOSIT_RECEIPT_MINT : WITHDRAW_ASSET_MINT);
      if (open) out.push(open);
    }
    out.push(ix);
  }
  return out;
}

export function jupLendDepositIxs(asset: string, amountRaw: bigint, signer: string) {
  return earnIxs('deposit', asset, amountRaw, signer);
}

export function jupLendWithdrawIxs(asset: string, amountRaw: bigint, signer: string) {
  return earnIxs('withdraw', asset, amountRaw, signer);
}

export interface EarnPosition {
  token: { address: string; assetAddress: string; decimals: number; symbol: string };
  ownerAddress: string;
  shares: string;
  underlyingAssets: string;
  underlyingBalance: string;
}

/** The wallet's underlying amount in one vault, in the smallest unit. 0 when it has none. */
export async function jupLendPositionRaw(wallet: string, assetMint: string): Promise<bigint> {
  const rows = await callJson<EarnPosition[]>(`${JUP_BASE}/lend/v1/earn/positions?users=${wallet}`);
  const row = (Array.isArray(rows) ? rows : []).find(
    (r) => r.token?.assetAddress === assetMint && (!r.ownerAddress || r.ownerAddress === wallet),
  );
  if (!row) return BigInt(0);
  try {
    return BigInt(row.underlyingAssets || '0');
  } catch {
    return BigInt(0);
  }
}
