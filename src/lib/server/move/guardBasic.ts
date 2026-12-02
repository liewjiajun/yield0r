// Solana's own programs are on the allowlist, but each may only be used the way the protocol APIs use it:
// wrapping and unwrapping the wallet's SOL, opening the wallet's own token accounts, and Kamino's lookup table.
// Anything else (a token transfer, an approval, SOL sent elsewhere) is refused.
import {
  AddressLookupTableProgram, PublicKey, SystemProgram, type TransactionInstruction,
} from '@solana/web3.js';
import {
  ASSOCIATED_TOKEN_PROGRAM_ID, NATIVE_MINT, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync,
} from '@solana/spl-token';

// Instruction tags, from the System, Token, Associated Token and Address Lookup Table programs.
const SYSTEM_TRANSFER = 2;
const TOKEN_CLOSE_ACCOUNT = 9;
const TOKEN_SYNC_NATIVE = 17;
const ATA_CREATE = 0;
const ATA_CREATE_IDEMPOTENT = 1;
const LUT_CREATE = 0;
const LUT_EXTEND = 2;

function wsolAccounts(wallet: PublicKey): PublicKey[] {
  return [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((p) => getAssociatedTokenAddressSync(NATIVE_MINT, wallet, false, p));
}

/** Null when the instruction is an allowed use of a Solana program, else the reason in plain words. */
export function basicUseProblem(ix: TransactionInstruction, wallet: PublicKey): string | null {
  const pid = ix.programId;
  const key = (i: number) => ix.keys[i]?.pubkey;
  if (pid.equals(SystemProgram.programId)) {
    if (ix.data.length < 4 || ix.data.readUInt32LE(0) !== SYSTEM_TRANSFER) return 'A System instruction does something other than wrap SOL.';
    const to = key(1);
    if (!key(0)?.equals(wallet) || !to || !wsolAccounts(wallet).some((a) => a.equals(to))) {
      return 'A SOL transfer goes somewhere other than the wallet\'s own wrapped SOL account.';
    }
    return null;
  }
  if (pid.equals(TOKEN_PROGRAM_ID) || pid.equals(TOKEN_2022_PROGRAM_ID)) {
    const tag = ix.data[0];
    if (tag === TOKEN_SYNC_NATIVE) return null;
    if (tag === TOKEN_CLOSE_ACCOUNT && key(1)?.equals(wallet) && key(2)?.equals(wallet)) return null;
    return 'A token instruction would move or hand over coins, which a move never needs.';
  }
  if (pid.equals(ASSOCIATED_TOKEN_PROGRAM_ID)) {
    const tag = ix.data.length === 0 ? ATA_CREATE : ix.data[0];
    if ((tag === ATA_CREATE || tag === ATA_CREATE_IDEMPOTENT) && key(0)?.equals(wallet) && key(2)?.equals(wallet)) return null;
    return 'A token account would be opened for someone other than the wallet.';
  }
  if (pid.equals(AddressLookupTableProgram.programId)) {
    const tag = ix.data.length >= 4 ? ix.data.readUInt32LE(0) : -1;
    const authority = key(1);
    if ((tag === LUT_CREATE || tag === LUT_EXTEND) && authority?.equals(wallet)) return null;
    return 'A lookup table instruction is not one the protocols use.';
  }
  return null;
}
