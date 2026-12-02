// MoveRequest in, MovePlan out: checked, built, guarded, simulated and priced.
import { Buffer } from 'node:buffer';
import type { Connection, PublicKey } from '@solana/web3.js';
import type { MoveLeg, MovePlan, MoveRequest, MoveSimulation } from '../../types';
import { getConnection } from '../rpc';
import { buildGroups, type Built } from './build';
import { existingAccounts, latestBlockhash, loadLookupTables, solBalanceLamports, waitPastSlot } from './chain';
import { expectedNativeLamports, priceCosts } from './costs';
import { choosePrice, tightLimit, txFeeLamports } from './fee';
import { guardInstructions, guardTransaction } from './guard';
import { lookupTableSlot, readComputeBudget, MAX_UNITS } from './ix';
import { kaminoErrorText } from './kamino';
import { PlainError } from './http';
import { accountOpens, draft, dropNoopOpens, split, type Draft } from './pack';
import { checkRequest, resolveAmount } from './resolve';
import { notRun, simulateTx, type SimResult } from './simulate';
import { toWhole } from './units';

export function failedPlan(error: string, extra: Partial<MovePlan> = {}): MovePlan {
  return {
    ok: false, error, steps: [], inAmount: '', inSymbol: '', outAmountExpected: '', outAmountMin: '', outSymbol: '',
    swap: null, costs: { networkFeeSol: 0, rentSol: 0, swapLossUsd: null, totalUsd: null },
    transactions: [], approvals: 1, simulation: [], blockhash: '', lastValidBlockHeight: 0, warnings: [], ...extra,
  };
}

const strip = (s: SimResult): MoveSimulation => ({
  ran: s.ran, ok: s.ok, unitsConsumed: s.unitsConsumed, solChange: s.solChange, error: s.error, logsTail: s.logsTail,
});

/**
 * Smaller swap routes to try, in order, when the move does not fit in two transactions.
 * Jupiter warns that values below about 50 can worsen pricing, so we step down gently and stop at 40.
 */
const ROUTE_SIZES: (number | undefined)[] = [undefined, 50, 40];

/** True when a test run stopped because the unit limit was too low, not because the move is wrong. */
const outOfUnits = (s: SimResult) => s.logsTail.some((l) => /exceeded CUs meter|computational budget exceeded/i.test(l));

export async function buildPlan(req: MoveRequest, conn: Connection = getConnection()): Promise<MovePlan> {
  try {
    const c = checkRequest(req);
    if (!c.ok) return failedPlan(c.error);
    const amt = await resolveAmount(conn, c.wallet, c.from, req.amount);
    if (!amt.ok) return failedPlan(amt.error);
    let plan = await attempt(conn, c.wallet, c.from, c.to, c.slippageBps, amt.amountRaw, amt.amountWhole);
    // Kamino ties its account setup to a recent slot. If that slot is unusable, fresh instructions fix it.
    if (!plan.ok && plan.simulation.some((s) => s.logsTail.some((l) => l.includes('is not a recent slot')))) {
      plan = await attempt(conn, c.wallet, c.from, c.to, c.slippageBps, amt.amountRaw, amt.amountWhole);
    }
    return plan;
  } catch (e) {
    const known = kaminoErrorText(e) ?? (e instanceof PlainError ? e.message : null);
    if (known) return failedPlan(known);
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[move plan] failed:', msg);
    return failedPlan(`The move could not be prepared: ${msg.slice(0, 200)}`);
  }
}

interface Packed { built: Built; drafts: Draft[]; price: bigint; tables: Map<string, Draft['tables'][number]> }

async function pack(conn: Connection, wallet: PublicKey, from: MoveLeg, to: MoveLeg, slippageBps: number, amountRaw: bigint): Promise<Packed | string> {
  const { blockhash } = await latestBlockhash(conn);
  for (const maxAccounts of from.mint === to.mint ? [undefined] : ROUTE_SIZES) {
    const built = await buildGroups({ conn, wallet, from, to, amountRaw, slippageBps, maxAccounts });
    built.groups = dropNoopOpens(built.groups, await existingAccounts(conn, accountOpens(built.groups)));
    const all = built.groups.flatMap((g) => g.ixs);
    const g = guardInstructions(all, wallet, 'plan');
    if (!g.ok) return `yield0r refused this move for safety: ${g.reason}`;
    const loaded = await loadLookupTables(conn, built.groups.flatMap((x) => x.lookupTables));
    const tables = new Map(loaded.map((t) => [t.key.toBase58(), t]));
    const price = await choosePrice(conn, all);
    const drafts = split(wallet, built.groups, tables, blockhash, price);
    if (drafts) return { built, drafts, price, tables };
  }
  return 'This move is too large to fit in two Solana transactions.';
}

async function attempt(
  conn: Connection, wallet: PublicKey, from: MoveLeg, to: MoveLeg, slippageBps: number, amountRaw: bigint, amountWhole: string,
): Promise<MovePlan> {
  const preLamports = Number(await solBalanceLamports(conn, wallet));
  const packed = await pack(conn, wallet, from, to, slippageBps, amountRaw);
  if (typeof packed === 'string') return failedPlan(packed);
  const { built, price, tables } = packed;

  // The first transaction runs at the full limit, then again at a limit tightened to what it used.
  // A second transaction cannot run before the first lands, so it keeps the limit its APIs asked for.
  const sims: SimResult[] = [];
  const limits: number[] = [];
  for (let i = 0; i < packed.drafts.length; i++) {
    const d0 = packed.drafts[i];
    if (i > 0) { sims.push(notRun()); limits.push(readComputeBudget(d0.ixs[0])?.limit ?? MAX_UNITS); continue; }
    let d = draft(wallet, d0.groups, tables, d0.tx.message.recentBlockhash, MAX_UNITS, price);
    const lutSlot = lookupTableSlot(d.ixs);
    if (lutSlot !== null) await waitPastSlot(conn, lutSlot);
    let s = await simulateTx(conn, d.tx, [wallet], preLamports);
    let limit = MAX_UNITS;
    if (s.ok && s.unitsConsumed) {
      limit = tightLimit(s.unitsConsumed);
      d = draft(wallet, d0.groups, tables, d0.tx.message.recentBlockhash, limit, price);
      s = await simulateTx(conn, d.tx, [wallet], preLamports);
      // The same transaction can need more units on a later run. Widen the limit and try again.
      while (!s.ok && outOfUnits(s) && limit < MAX_UNITS) {
        limit = Math.min(MAX_UNITS, limit * 2);
        d = draft(wallet, d0.groups, tables, d0.tx.message.recentBlockhash, limit, price);
        s = await simulateTx(conn, d.tx, [wallet], preLamports);
      }
    }
    sims.push(s);
    limits.push(limit);
  }

  // Compile the final transactions with the newest blockhash, so the wallet has the most time to sign.
  const { blockhash, lastValidBlockHeight } = await latestBlockhash(conn);
  const finals = packed.drafts.map((d, i) => draft(wallet, d.groups, tables, blockhash, limits[i], price));
  for (const d of finals) {
    const g = guardTransaction(d.tx, wallet, 'plan', d.tables);
    if (!g.ok) return failedPlan(`yield0r refused this move for safety: ${g.reason}`);
  }

  const fees = limits.map((l) => txFeeLamports(l, price));
  const two = finals.length > 1;
  const observed = sims[0].postLamports[0] ?? null;
  const priced = await priceCosts({
    from, to, amountRaw, outExpectedRaw: built.outExpectedRaw, swapped: built.swap !== null,
    feeLamports: fees.reduce((s, f) => s + f, 0),
    simulatedFeeLamports: fees[0],
    observedSolChangeLamports: observed === null ? null : observed - preLamports,
    // The first of two transactions ends with the coin in the wallet, not yet deposited.
    expectedNativeLamports: expectedNativeLamports(from, two ? { ...to, protocol: 'wallet' } : to, amountRaw, built.outExpectedRaw),
    allSimulated: !two,
  });

  const steps = built.groups.map((g, gi) => ({
    kind: g.kind, label: built.labels[gi], tx: Math.max(0, finals.findIndex((d) => d.groups.includes(g))),
  }));
  const warnings = [...built.warnings, ...priced.warnings];
  if (two) warnings.push(`This move needs two transactions. Your wallet asks once. If the second one fails, your money waits in your wallet as ${to.symbol}.`);
  const bad = sims.find((s) => s.ran && !s.ok);
  return {
    ok: !bad,
    ...(bad ? { error: bad.error ?? 'The test run failed.' } : {}),
    steps,
    inAmount: amountWhole,
    inSymbol: from.symbol,
    outAmountExpected: toWhole(built.outExpectedRaw, to.decimals),
    outAmountMin: toWhole(built.outMinRaw, to.decimals),
    outSymbol: to.symbol,
    swap: built.swap,
    costs: priced.costs,
    transactions: bad ? [] : finals.map((d) => Buffer.from(d.tx.serialize()).toString('base64')),
    approvals: 1,
    simulation: sims.map(strip),
    blockhash,
    lastValidBlockHeight,
    warnings,
  };
}

/** Sizes of the transactions in a plan, in bytes. For reports and tests. */
export function planBytes(plan: MovePlan): number[] {
  return plan.transactions.map((t) => Buffer.from(t, 'base64').length);
}
