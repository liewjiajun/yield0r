// Turning protocol API instructions into web3.js instructions, and handling compute budget ones.
import { ComputeBudgetProgram, PublicKey, TransactionInstruction } from '@solana/web3.js';

/** Jupiter's shape (swap and Lend). Data is base64. */
export interface JupIx {
  programId: string;
  accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: string;
}

/** Kamino's shape. Roles are strings. Data is base64. */
export interface KaminoIx {
  programAddress: string;
  accounts: { address: string; role: string }[];
  data: string;
}

const KAMINO_ROLES: Record<string, { isSigner: boolean; isWritable: boolean }> = {
  READONLY: { isSigner: false, isWritable: false },
  WRITABLE: { isSigner: false, isWritable: true },
  READONLY_SIGNER: { isSigner: true, isWritable: false },
  WRITABLE_SIGNER: { isSigner: true, isWritable: true },
};

export function fromJupiter(ix: JupIx): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: !!a.isSigner, isWritable: !!a.isWritable })),
    data: Buffer.from(ix.data, 'base64'),
  });
}

export function fromKamino(ix: KaminoIx): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programAddress),
    keys: ix.accounts.map((a) => {
      const role = KAMINO_ROLES[a.role];
      if (!role) throw new Error(`Unknown Kamino account role ${a.role}`);
      return { pubkey: new PublicKey(a.address), ...role };
    }),
    data: Buffer.from(ix.data, 'base64'),
  });
}

export const COMPUTE_BUDGET_ID = ComputeBudgetProgram.programId.toBase58();

// Compute budget instruction tags (first data byte), from the Solana compute budget program.
const TAG_UNIT_LIMIT = 2;
const TAG_UNIT_PRICE = 3;

export function isComputeBudget(ix: TransactionInstruction): boolean {
  return ix.programId.toBase58() === COMPUTE_BUDGET_ID;
}

/** Read the unit limit or unit price a compute budget instruction sets. Null for any other kind. */
export function readComputeBudget(ix: TransactionInstruction): { limit?: number; microLamports?: bigint } | null {
  if (!isComputeBudget(ix) || ix.data.length < 1) return null;
  const tag = ix.data[0];
  if (tag === TAG_UNIT_LIMIT && ix.data.length >= 5) return { limit: ix.data.readUInt32LE(1) };
  if (tag === TAG_UNIT_PRICE && ix.data.length >= 9) return { microLamports: ix.data.readBigUInt64LE(1) };
  return null;
}

export const MAX_UNITS = 1_400_000;

/**
 * Remove every compute budget instruction from a group of instructions and put back exactly one
 * unit limit and one unit price at the front. Two of the same kind make a transaction fail.
 */
export function withOneComputeBudget(ixs: TransactionInstruction[], units: number, microLamports: bigint): TransactionInstruction[] {
  const rest = ixs.filter((ix) => !isComputeBudget(ix));
  const limit = Math.max(1, Math.min(MAX_UNITS, Math.ceil(units)));
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: limit }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports }),
    ...rest,
  ];
}

/** Priority fee in lamports for a unit limit and a price in micro lamports per unit. */
export function priorityFeeLamports(units: number, microLamports: bigint): number {
  return Number((BigInt(Math.ceil(units)) * microLamports + BigInt(999_999)) / BigInt(1_000_000));
}

/**
 * The recent slot inside a "create lookup table" instruction (Kamino adds one on a first deposit).
 * Layout from the address lookup table program: u32 tag 0, u64 recent slot, u8 bump. Null when there is none.
 */
export function lookupTableSlot(ixs: TransactionInstruction[]): number | null {
  let max: number | null = null;
  for (const ix of ixs) {
    if (ix.programId.toBase58() !== 'AddressLookupTab1e1111111111111111111111111') continue;
    if (ix.data.length < 12 || ix.data.readUInt32LE(0) !== 0) continue;
    const slot = Number(ix.data.readBigUInt64LE(4));
    if (max === null || slot > max) max = slot;
  }
  return max;
}
