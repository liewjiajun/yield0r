// Packing instruction groups into version 0 transactions that fit in one packet.
import {
  PublicKey, TransactionMessage, VersionedTransaction,
  type AddressLookupTableAccount, type TransactionInstruction,
} from '@solana/web3.js';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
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

/** The most transactions one move may use. The wallet still approves once. */
export const MAX_TXS = 3;

/** Every way to cut `n` groups into `k` runs, in order, with the latest first cut first. */
function cutsFor(n: number, k: number): number[][] {
  if (k === 1) return [[]];
  const out: number[][] = [];
  for (let c = n - 1; c >= 1; c--) {
    for (const rest of cutsFor(n - c, k - 1)) out.push([c, ...rest.map((r) => r + c)]);
  }
  return out;
}

/**
 * Pack the groups, in order, into as few transactions as fit, at most `maxTxs`, each at most MAX_TX_BYTES.
 * A group is never cut. Among cuts with the same count, the first transaction takes as many groups as it can,
 * so a move of [leave, swap, enter] that needs two still splits before the deposit, as it always has.
 * Returns null when no packing fits.
 */
export function split(
  payer: PublicKey, groups: Group[], all: Map<string, AddressLookupTableAccount>, blockhash: string, microLamports: bigint,
  maxTxs = MAX_TXS,
): Draft[] | null {
  const one = draft(payer, groups, all, blockhash, null, microLamports);
  if (one.bytes <= MAX_TX_BYTES) return [one];
  const memo = new Map<string, Draft>();
  const run = (a: number, b: number): Draft => {
    const key = `${a}:${b}`;
    if (!memo.has(key)) memo.set(key, draft(payer, groups.slice(a, b), all, blockhash, null, microLamports));
    return memo.get(key)!;
  };
  for (let k = 2; k <= Math.min(maxTxs, groups.length); k++) {
    for (const cuts of cutsFor(groups.length, k)) {
      const edges = [0, ...cuts, groups.length];
      const drafts: Draft[] = [];
      let fits = true;
      for (let i = 0; i < k && fits; i++) {
        const d = run(edges[i], edges[i + 1]);
        fits = d.bytes <= MAX_TX_BYTES;
        drafts.push(d);
      }
      if (fits) return drafts;
    }
  }
  return null;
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
  // An account an earlier step closes must be opened again, so its open is kept.
  const closed = new Set<string>();
  return groups.map((g) => {
    const ixs: TransactionInstruction[] = [];
    for (const ix of g.ixs) {
      const opened = ix.programId.toBase58() === ATA_PROGRAM && ix.data[0] === ATA_CREATE_IDEMPOTENT ? ix.keys[1]?.pubkey.toBase58() : undefined;
      if (opened && existing.has(opened) && !closed.has(opened)) continue;
      if (ix.programId.toBase58() === TOKEN_PROGRAM && ix.data[0] === TOKEN_CLOSE_ACCOUNT && ix.keys[0]) closed.add(ix.keys[0].pubkey.toBase58());
      ixs.push(ix);
    }
    return { ...g, ixs };
  });
}

// The classic token program's close account tag, from the SPL token program.
const TOKEN_PROGRAM = TOKEN_PROGRAM_ID.toBase58();
const TOKEN_CLOSE_ACCOUNT = 9;
