// The three parts of a move as instruction groups: leave, swap, enter. No packing here.
import type { Connection, PublicKey, TransactionInstruction } from '@solana/web3.js';
import type { MoveLeg } from '../../types';
import type { PoolExtras } from './poolParts';
import type { Pool } from './raydiumPool';
import { expectedNativeLamports } from './costs';
import { accountExists } from './chain';
import { jupLendDepositIxs, jupLendWithdrawIxs } from './jupiterLend';
import { getQuote, getSwapIxs, routeLabels } from './jupiterSwap';
import { kaminoDepositIxs, kaminoWithdrawIxs } from './kamino';
import { ApiError, PlainError } from './http';
import type { Group } from './pack';
import { PROTOCOL_NAME, WSOL } from './resolve';
import { pretty, toWhole } from './units';
import { unwrapIx, unwrapsItself, wrapIxs, wrapsItself, wsolAccount } from './wsol';

export interface BuildInput {
  conn: Connection;
  wallet: PublicKey;
  from: MoveLeg;
  to: MoveLeg;
  amountRaw: bigint;
  slippageBps: number;
  maxAccounts?: number;          // asks Jupiter for a smaller route when the move does not fit
  pool?: Pool;                   // set when one end of the move is a Raydium pool, already admitted
  exitBoth?: boolean;            // out of a pool: both coins stay in the wallet
  excludeDexes?: string[];       // Jupiter exchange labels to leave out, after a swap failed on one of them
}

export interface Built {
  groups: Group[];
  labels: string[];              // one per group, same order
  inWhole: string;
  outExpectedRaw: bigint;
  outMinRaw: bigint;
  swap: null | { priceImpactPct: number; slippageBps: number; route: string[] };
  warnings: string[];
  /** One per group: where the money is once that group has run, finishing "Your money is ...". */
  after: string[];
  /** One per group: native SOL the move has sent out (negative) or brought in by the end of that group, before fees and rent. */
  nativeAfter: bigint[];
  /** Set by pool moves. */
  pool?: PoolExtras;
  /** The refusal to give when the groups do not fit in three transactions, when this move has a better one. */
  tooLarge?: string;
}


/** Extra lamports wrapped before a Jupiter Lend SOL deposit, as in Jupiter's own wrap example. */
const WRAP_MARGIN = BigInt(10_000);

export type Form = 'native' | 'wrapped' | 'token';

export async function leave(inp: BuildInput): Promise<{ group: Group | null; form: Form }> {
  const { from, wallet, amountRaw } = inp;
  const w = wallet.toBase58();
  const isSol = from.mint === WSOL;
  if (from.protocol === 'jupiter-lend') {
    const ixs = await jupLendWithdrawIxs(from.mint, amountRaw, w);
    return { group: { kind: 'withdraw', ixs, lookupTables: [] }, form: isSol ? (unwrapsItself(ixs, wallet) ? 'native' : 'wrapped') : 'token' };
  }
  if (from.protocol === 'kamino-lend') {
    const k = await kaminoWithdrawIxs(w, from.kamino!.market, from.kamino!.reserve, toWhole(amountRaw, from.decimals)).catch((e) => {
      // The deposit was found before this step, so a missing obligation here means Kamino's transaction
      // service only reaches the wallet's default account and this deposit sits in another one.
      if (e instanceof ApiError && e.code === 'KLEND_OBLIGATION_NOT_FOUND') {
        throw new PlainError('Your Kamino deposit is held in an account that Kamino\'s transaction service cannot reach. Take it out in the Kamino app.');
      }
      throw e;
    });
    const form: Form = isSol ? (unwrapsItself(k.instructions, wallet) ? 'native' : 'wrapped') : 'token';
    return { group: { kind: 'withdraw', ixs: k.instructions, lookupTables: k.lookupTables }, form };
  }
  return { group: null, form: isSol ? 'native' : 'token' };
}

/** Make the leaving SOL native when the next step wants native SOL. */
export function toNative(groups: Group[], form: Form, wallet: PublicKey): Form {
  if (form !== 'wrapped') return form;
  const g = groups[groups.length - 1];
  if (g) g.ixs.push(unwrapIx(wallet));
  return 'native';
}

export async function enter(inp: BuildInput, depositRaw: bigint, form: Form): Promise<{ group: Group | null; form: Form; unwrapFirst: boolean }> {
  const { to, wallet, conn } = inp;
  const w = wallet.toBase58();
  const isSol = to.mint === WSOL;
  if (to.protocol === 'jupiter-lend') {
    const dep = await jupLendDepositIxs(to.mint, depositRaw, w);
    if (!isSol || form === 'wrapped' || wrapsItself(dep, wallet)) return { group: { kind: 'deposit', ixs: dep, lookupTables: [] }, form, unwrapFirst: false };
    const existed = await accountExists(conn, wsolAccount(wallet));
    const ixs: TransactionInstruction[] = [...wrapIxs(wallet, depositRaw + WRAP_MARGIN), ...dep, ...(existed ? [] : [unwrapIx(wallet)])];
    return { group: { kind: 'deposit', ixs, lookupTables: [] }, form, unwrapFirst: false };
  }
  if (to.protocol === 'kamino-lend') {
    const k = await kaminoDepositIxs(w, to.kamino!.market, to.kamino!.reserve, toWhole(depositRaw, to.decimals));
    let ixs = k.instructions;
    let unwrapFirst = false;
    if (isSol && wrapsItself(ixs, wallet)) unwrapFirst = form === 'wrapped';
    else if (isSol && form === 'native') ixs = [...wrapIxs(wallet, depositRaw), ...ixs];
    return { group: { kind: 'deposit', ixs, lookupTables: k.lookupTables }, form, unwrapFirst };
  }
  // wallet or staking coin: the coin simply stays in the wallet, as native SOL when it is SOL.
  return { group: null, form, unwrapFirst: isSol && form === 'wrapped' };
}

export async function buildGroups(inp: BuildInput): Promise<Built> {
  const { from, to, wallet, amountRaw, slippageBps } = inp;
  const groups: Group[] = [];
  const labels: string[] = [];
  const warnings: string[] = [];
  const inWhole = toWhole(amountRaw, from.decimals);

  const after: string[] = [];
  const nativeAfter: bigint[] = [];
  const left = await leave(inp);
  let form = left.form;
  if (left.group) {
    groups.push(left.group);
    labels.push(`Take ${pretty(inWhole)} ${from.symbol} out of ${PROTOCOL_NAME[from.protocol]}`);
    after.push(`in your wallet as ${pretty(inWhole)} ${from.symbol}`);
    nativeAfter.push(expectedNativeLamports(from, inWallet(from), amountRaw, amountRaw));
  }

  let outExpectedRaw = amountRaw;
  let outMinRaw = amountRaw;
  let swap: Built['swap'] = null;
  if (from.mint !== to.mint) {
    if (from.mint === WSOL) form = toNative(groups, form, wallet);
    const quote = await getQuote(from.mint, to.mint, amountRaw, slippageBps, inp.maxAccounts, inp.excludeDexes);
    const s = await getSwapIxs(quote, wallet.toBase58());
    outExpectedRaw = BigInt(quote.outAmount);
    outMinRaw = BigInt(quote.otherAmountThreshold);
    swap = { priceImpactPct: Number(quote.priceImpactPct) * 100, slippageBps: quote.slippageBps, route: routeLabels(quote) };
    groups.push({ kind: 'swap', ixs: [...s.computeBudget, ...s.main], lookupTables: s.lookupTables });
    labels.push(`Swap ${pretty(inWhole)} ${from.symbol} for at least ${pretty(toWhole(outMinRaw, to.decimals))} ${to.symbol} through Jupiter`);
    after.push(`in your wallet as at least ${pretty(toWhole(outMinRaw, to.decimals))} ${to.symbol}`);
    nativeAfter.push(expectedNativeLamports(from, inWallet(to), amountRaw, outExpectedRaw));
    form = to.mint === WSOL ? 'native' : 'token';
  }

  const depositRaw = swap ? outMinRaw : amountRaw;
  const entered = await enter(inp, depositRaw, form);
  if (entered.unwrapFirst) toNative(groups, 'wrapped', wallet);
  if (entered.group) {
    groups.push(entered.group);
    labels.push(`Put ${pretty(toWhole(depositRaw, to.decimals))} ${to.symbol} into ${PROTOCOL_NAME[to.protocol]}`);
    after.push(`in ${PROTOCOL_NAME[to.protocol]} as ${pretty(toWhole(depositRaw, to.decimals))} ${to.symbol}`);
    nativeAfter.push(BigInt(0));
    if (swap) warnings.push(`The deposit uses the guaranteed minimum from the swap, ${pretty(toWhole(outMinRaw, to.decimals))} ${to.symbol}. Anything the swap gives above that stays in your wallet as ${to.symbol}.`);
  }
  warnings.push(...(await wsolWarning(inp, groups)));
  // The last group ends where the move ends, so its SOL change is the whole move's.
  if (nativeAfter.length > 0) nativeAfter[nativeAfter.length - 1] = expectedNativeLamports(from, to, amountRaw, outExpectedRaw);
  return { groups, labels, inWhole, outExpectedRaw, outMinRaw, swap, warnings, after, nativeAfter };
}

/** Closing the wrapped SOL account returns everything in it, not only this move's SOL. Say so when it held some already. */
export async function wsolWarning(inp: BuildInput, groups: Group[]): Promise<string[]> {
  const closesWsol = groups.some((g) => unwrapsItself(g.ixs, inp.wallet));
  if (closesWsol && (await accountExists(inp.conn, wsolAccount(inp.wallet)).catch(() => false))) {
    return ['Your wrapped SOL account is closed on the way, so any wrapped SOL already in it comes back as plain SOL.'];
  }
  return [];
}

/** The wallet leg of a coin: where it sits between two steps. */
export function inWallet(leg: MoveLeg): MoveLeg {
  return { protocol: 'wallet', mint: leg.mint, decimals: leg.decimals, symbol: leg.symbol };
}
