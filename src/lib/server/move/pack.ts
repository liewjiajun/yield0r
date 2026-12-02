// Packing instruction groups into version 0 transactions that fit in one packet.
import {
  PublicKey, TransactionMessage, VersionedTransaction,
  type AddressLookupTableAccount, type TransactionInstruction,
} from '@solana/web3.js';
import { isComputeBudget, readComputeBudget, withOneComputeBudget, MAX_UNITS } from './ix';

export const MAX_TX_BYTES = 1232;

/** One part of a move (leave, swap or enter): its instructions and the lookup tables its API gave. */
export interface Group {
  kind: 'withdraw' | 'swap' | 'deposit';
  ixs: TransactionInstruction[];
  lookupTables: string[];
}

/** The unit limits and prices the APIs asked for, before we merge them. */
export function requestedBudget(ixs: TransactionInstruction[]): { limits: number[]; prices: bigint[] } {
  const limits: number[] = [];
  const prices: bigint[] = [];
  for (const ix of ixs) {
    const b = readComputeBudget(ix);
    if (b?.limit !== undefined) limits.push(b.limit);
    if (b?.microLamports !== undefined) prices.push(b.microLamports);
  }
  return { limits, prices };
}

export function compile(
  payer: PublicKey, ixs: TransactionInstruction[], tables: AddressLookupTableAccount[], blockhash: string,
): VersionedTransaction {
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(tables);
  return new VersionedTransaction(message);
}

/** Serialized size with an empty signature, or Infinity when it cannot even be serialized. */
export function txBytes(tx: VersionedTransaction): number {
  try {
    return tx.serialize().length;
  } catch {
    return Infinity;
  }
}

export interface Draft {
  groups: Group[];
  ixs: TransactionInstruction[];      // with exactly one unit limit and one unit price at the front
  tables: AddressLookupTableAccount[];
  tx: VersionedTransaction;
  bytes: number;
  requestedUnits: number;             // sum of the limits the APIs asked for
}

/** Solana grants 200,000 units for each instruction when no limit is set. Used when an API asks for none. */
export const DEFAULT_UNITS_PER_IX = 200_000;

/** The units a group asked for, or the runtime's default for its instructions when it asked for none. */
export function groupUnits(g: Group): number {
  const asked = requestedBudget(g.ixs).limits.reduce((s, n) => s + n, 0);
  if (asked > 0) return asked;
  return DEFAULT_UNITS_PER_IX * g.ixs.filter((ix) => !isComputeBudget(ix)).length;
}

function tablesFor(groups: Group[], all: Map<string, AddressLookupTableAccount>): AddressLookupTableAccount[] {
  const keys = new Set(groups.flatMap((g) => g.lookupTables));
  return [...keys].map((k) => all.get(k)).filter((t): t is AddressLookupTableAccount => !!t);
}

/** Build one transaction from some groups, with the given unit limit and price. */
export function draft(
  payer: PublicKey, groups: Group[], all: Map<string, AddressLookupTableAccount>, blockhash: string,
  units: number | null, microLamports: bigint,
): Draft {
  const raw = groups.flatMap((g) => g.ixs);
  const asked = groups.reduce((s, g) => s + groupUnits(g), 0);
  const limit = units ?? Math.min(MAX_UNITS, asked);
  const ixs = withOneComputeBudget(raw, limit, microLamports);
  const tables = tablesFor(groups, all);
  let tx: VersionedTransaction;
  let bytes = Infinity;
  try {
    tx = compile(payer, ixs, tables, blockhash);
    bytes = txBytes(tx);
  } catch {
    tx = compile(payer, ixs.slice(0, 2), [], blockhash);     // placeholder; bytes stays Infinity
  }
  return { groups, ixs, tables, tx, bytes, requestedUnits: asked };
}

/**
 * Put all groups in one transaction when it fits, else two: [leave + swap] then [enter].
 * Returns null when even the split does not fit.
 */
export function split(
  payer: PublicKey, groups: Group[], all: Map<string, AddressLookupTableAccount>, blockhash: string, microLamports: bigint,
): Draft[] | null {
  const one = draft(payer, groups, all, blockhash, null, microLamports);
  if (one.bytes <= MAX_TX_BYTES) return [one];
  const enter = groups.filter((g) => g.kind === 'deposit');
  const first = groups.filter((g) => g.kind !== 'deposit');
  if (enter.length === 0 || first.length === 0) return null;
  const a = draft(payer, first, all, blockhash, null, microLamports);
  const b = draft(payer, enter, all, blockhash, null, microLamports);
  if (a.bytes > MAX_TX_BYTES || b.bytes > MAX_TX_BYTES) return null;
  return [a, b];
}

/** Every program a draft calls at the top level, minus the compute budget. */
export function programsOf(ixs: TransactionInstruction[]): string[] {
  return [...new Set(ixs.filter((ix) => !isComputeBudget(ix)).map((ix) => ix.programId.toBase58()))];
}

/** Writable accounts, used to ask the RPC what recent transactions paid to touch them. */
export function writableKeys(ixs: TransactionInstruction[]): PublicKey[] {
  const seen = new Map<string, PublicKey>();
  for (const ix of ixs) for (const k of ix.keys) if (k.isWritable) seen.set(k.pubkey.toBase58(), k.pubkey);
  return [...seen.values()];
}

const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const ATA_CREATE_IDEMPOTENT = 1;

/** Token accounts that "open if missing" instructions would open. */
export function accountOpens(groups: Group[]): PublicKey[] {
  const out = new Map<string, PublicKey>();
  for (const g of groups) for (const ix of g.ixs) {
    if (ix.programId.toBase58() === ATA_PROGRAM && ix.data[0] === ATA_CREATE_IDEMPOTENT && ix.keys[1]) out.set(ix.keys[1].pubkey.toBase58(), ix.keys[1].pubkey);
  }
  return [...out.values()];
}

/**
 * Drop "open if missing" instructions for token accounts that already exist: they do nothing and cost bytes.
 * Jupiter's size guide suggests the same. If the account is closed before the move lands, the move fails safely.
 */
export function dropNoopOpens(groups: Group[], existing: Set<string>): Group[] {
  return groups.map((g) => ({
    ...g,
    ixs: g.ixs.filter((ix) => !(ix.programId.toBase58() === ATA_PROGRAM && ix.data[0] === ATA_CREATE_IDEMPOTENT
      && ix.keys[1] && existing.has(ix.keys[1].pubkey.toBase58()))),
  }));
}
