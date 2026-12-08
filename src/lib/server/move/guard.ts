// The last check before a transaction leaves the server: known programs only, and the wallet signs alone.
import {
  AddressLookupTableProgram, ComputeBudgetProgram, PublicKey, SystemProgram, TransactionMessage,
  type AddressLookupTableAccount, type TransactionInstruction, type VersionedTransaction,
} from '@solana/web3.js';
import { basicUseProblem } from './guardBasic';
import { raydiumUseProblem } from './guardRaydium';
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { JUP_LEND_EARN } from './jupiterLend';
import { JUP_SWAP } from './jupiterSwap';
import { KAMINO_LEND } from './kamino';
import { RAYDIUM_AMM_V4 } from './raydium';

/**
 * Programs a move may call at the top level. Solana's own programs come from the libraries' constants;
 * the protocol programs are documented in jupiterLend.ts, jupiterSwap.ts, kamino.ts and raydium.ts.
 */
export const ALLOWED_PROGRAMS: Record<string, string> = {
  [ComputeBudgetProgram.programId.toBase58()]: 'Compute budget',
  [SystemProgram.programId.toBase58()]: 'System',
  [AddressLookupTableProgram.programId.toBase58()]: 'Address lookup table',
  [TOKEN_PROGRAM_ID.toBase58()]: 'Token',
  [TOKEN_2022_PROGRAM_ID.toBase58()]: 'Token 2022',
  [ASSOCIATED_TOKEN_PROGRAM_ID.toBase58()]: 'Associated token account',
  [JUP_LEND_EARN]: 'Jupiter Lend Earn',
  [JUP_SWAP]: 'Jupiter swap',
  [KAMINO_LEND]: 'Kamino Lend',
  [RAYDIUM_AMM_V4]: 'Raydium standard pool',
};

export type GuardResult = { ok: true } | { ok: false; reason: string };

function breach(reason: string, context: string): GuardResult {
  // A breach means an API returned something we did not expect. Keep a record on the server.
  console.warn(`[move guard] refused (${context}): ${reason}`);
  return { ok: false, reason };
}

/** Check instructions before they are packed. */
export function guardInstructions(ixs: TransactionInstruction[], wallet: PublicKey, context = 'instructions'): GuardResult {
  for (const ix of ixs) {
    const pid = ix.programId.toBase58();
    if (!ALLOWED_PROGRAMS[pid]) return breach(`An instruction calls a program that is not on our list (${pid}).`, context);
    for (const k of ix.keys) {
      if (k.isSigner && !k.pubkey.equals(wallet)) {
        return breach(`An instruction asks for a second signer (${k.pubkey.toBase58()}).`, context);
      }
    }
    const misuse = basicUseProblem(ix, wallet) ?? raydiumUseProblem(ix, wallet);
    if (misuse) return breach(misuse, context);
  }
  return { ok: true };
}

/**
 * Check a packed transaction: the wallet pays and signs alone, and every top level program is allowed.
 * With the lookup tables it was compiled with, every instruction is decoded and checked again in full.
 */
export function guardTransaction(
  tx: VersionedTransaction, wallet: PublicKey, context = 'transaction', tables?: AddressLookupTableAccount[],
): GuardResult {
  const msg = tx.message;
  const keys = msg.staticAccountKeys;
  if (keys.length === 0 || !keys[0].equals(wallet)) return breach('The fee payer is not the wallet.', context);
  if (msg.header.numRequiredSignatures !== 1) {
    return breach(`The transaction needs ${msg.header.numRequiredSignatures} signatures; only the wallet may sign.`, context);
  }
  for (const ix of msg.compiledInstructions) {
    const pk = keys[ix.programIdIndex];
    if (!pk) return breach('An instruction takes its program from a lookup table.', context);
    const pid = pk.toBase58();
    if (!ALLOWED_PROGRAMS[pid]) return breach(`An instruction calls a program that is not on our list (${pid}).`, context);
  }
  if (!tables) return { ok: true };
  let ixs: TransactionInstruction[];
  try {
    ixs = TransactionMessage.decompile(msg, { addressLookupTableAccounts: tables }).instructions;
  } catch {
    return breach('The transaction could not be read back for checking.', context);
  }
  return guardInstructions(ixs, wallet, context);
}
