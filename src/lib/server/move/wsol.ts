// Native SOL around protocols that only take wrapped SOL.
// Jupiter Lend's API does not wrap or unwrap SOL (stated for its Borrow API, and its Earn SOL deposit is one
// program instruction that reads the wallet's wrapped SOL account). Kamino's API wraps and unwraps by itself.
// We look at what each API returned and only add wrapping where it is missing.
import { PublicKey, SystemProgram, type TransactionInstruction } from '@solana/web3.js';
import {
  NATIVE_MINT, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction, createSyncNativeInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';

export const WSOL_MINT = NATIVE_MINT.toBase58();

// Token program instruction tags, from the SPL token program.
const TAG_CLOSE_ACCOUNT = 9;
const TAG_SYNC_NATIVE = 17;

export function wsolAccount(wallet: PublicKey): PublicKey {
  return getAssociatedTokenAddressSync(NATIVE_MINT, wallet);
}

function hasTokenIx(ixs: TransactionInstruction[], tag: number, account: PublicKey): boolean {
  return ixs.some((ix) => ix.programId.equals(TOKEN_PROGRAM_ID) && ix.data[0] === tag && ix.keys[0]?.pubkey.equals(account));
}

/** True when the instructions already wrap native SOL into the wallet's wrapped SOL account. */
export function wrapsItself(ixs: TransactionInstruction[], wallet: PublicKey): boolean {
  return hasTokenIx(ixs, TAG_SYNC_NATIVE, wsolAccount(wallet));
}

/** True when the instructions already close the wallet's wrapped SOL account, which unwraps it. */
export function unwrapsItself(ixs: TransactionInstruction[], wallet: PublicKey): boolean {
  return hasTokenIx(ixs, TAG_CLOSE_ACCOUNT, wsolAccount(wallet));
}

/** Put `lamports` of native SOL into the wallet's wrapped SOL account, opening it when needed. */
export function wrapIxs(wallet: PublicKey, lamports: bigint): TransactionInstruction[] {
  const ata = wsolAccount(wallet);
  return [
    createAssociatedTokenAccountIdempotentInstruction(wallet, ata, wallet, NATIVE_MINT),
    SystemProgram.transfer({ fromPubkey: wallet, toPubkey: ata, lamports }),
    createSyncNativeInstruction(ata),
  ];
}

/** Close the wallet's wrapped SOL account: everything in it comes back as plain SOL, rent included. */
export function unwrapIx(wallet: PublicKey): TransactionInstruction {
  return createCloseAccountInstruction(wsolAccount(wallet), wallet, wallet);
}
