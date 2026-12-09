// MoveRequest in, MovePlan out: checked, built, guarded, simulated and priced.
import { Buffer } from 'node:buffer';
import type { Connection } from '@solana/web3.js';
import type { MovePlan, MoveRequest, MoveSimulation } from '../../types';
import { getConnection } from '../rpc';
import { buildGroups, type BuildInput, type Built } from './build';
import { buildInto } from './poolInto';
import { buildOut } from './poolOut';
import { loadPool, type Pool } from './raydiumPool';
import { manyTxWarning, nativeAfterFirst, planExtras, rentMeasurable, tooLargeText, waitsAs } from './planParts';
import { existingAccounts, latestBlockhash, loadLookupTables, solBalanceLamports, waitPastSlot } from './chain';
import { priceCosts } from './costs';
import { choosePrice, tightLimit, txFeeLamports } from './fee';
import { guardInstructions, guardTransaction } from './guard';
import { lookupTableSlot, readComputeBudget, MAX_UNITS } from './ix';
import { kaminoErrorText } from './kamino';
import { PlainError } from './http';
import { accountOpens, draft, dropNoopOpens, split, type Draft } from './pack';
import { checkRequest, resolveAmount } from './resolve';
import { notRun, simulateTx, type SimResult } from './simulate';
import { SwapRetries } from './swapRetry';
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
 * Smaller swap routes to try, in order, when the move does not fit in three transactions.
 * Jupiter warns that values below about 50 can worsen pricing, so we step down gently and only as far as needed.
 * 32 and 24 were added on 10 Dec 2026, when a pool share could not reach EURC on Jupiter Lend or USDG on Kamino
 * Lend at 40. Quotes that day for SOL and USDC into EURC, USDG and PYUSD, for $0.50 and for $5,000, came within
 * 0.1% of the unlimited quote at 32 and at 24, which is the spread between two quotes a second apart.
 */
export const ROUTE_SIZES: (number | undefined)[] = [undefined, 50, 40, 32, 24];

/** Jupiter has no way to swap these two coins at the moment. It comes and goes, so the sentence says to try again. */
export const NO_ROUTE_TEXT = 'Jupiter has no swap route for this move right now. Try again in a minute, or pick another place.';
const noRoute = (e: unknown) => e instanceof Error && /swap\/v1\/quote/.test(e.message) && /No routes found|NO_ROUTES_FOUND|COULD_NOT_FIND_ANY_ROUTE/i.test(e.message);

/** True when a test run stopped because the unit limit was too low, not because the move is wrong. */
const outOfUnits = (s: SimResult) => s.logsTail.some((l) => /exceeded CUs meter|computational budget exceeded/i.test(l));

/** What happened on the way to a plan: how many attempts were made and which exchanges were left out. For reports and tests. */
export interface PlanTrace { plan: MovePlan; attempts: number; excluded: string[] }

export async function buildPlan(req: MoveRequest, conn: Connection = getConnection()): Promise<MovePlan> {
  return (await buildPlanTraced(req, conn)).plan;
}

export async function buildPlanTraced(req: MoveRequest, conn: Connection = getConnection()): Promise<PlanTrace> {
  const retries = new SwapRetries(Date.now());
  const trace = (plan: MovePlan): PlanTrace => ({ plan, attempts: retries.attempts, excluded: [...retries.excluded] });
  try {
    const c = checkRequest(req);
    if (!c.ok) return trace(failedPlan(c.error));
    const amt = await resolveAmount(conn, c.wallet, c.from, req.amount);
    if (!amt.ok) return trace(failedPlan(amt.error));
    const poolLeg = c.from.protocol === 'raydium-lp' ? c.from : c.to.protocol === 'raydium-lp' ? c.to : null;
    const pool = poolLeg ? await loadPool(conn, poolLeg.pool!, poolLeg.mint) : undefined;
    if (pool && poolLeg!.decimals !== pool.lp.decimals) return trace(failedPlan('The pool share coin in the move has the wrong number of decimals.'));
    const job: Job = { conn, wallet: c.wallet, from: c.from, to: c.to, slippageBps: c.slippageBps, amountRaw: amt.amountRaw, pool, exitBoth: req.exitBoth === true };
    let plan = await attempt(job, amt.amountWhole);
    // Kamino ties its account setup to a recent slot. If that slot is unusable, fresh instructions fix it.
    if (!plan.ok && plan.simulation.some((s) => s.logsTail.some((l) => l.includes('is not a recent slot')))) {
      plan = await attempt(job, amt.amountWhole);
    }
    // A swap that failed for a reason a fresh quote can fix is tried again, leaving out the exchange that failed.
    for (;;) {
      const first = plan.simulation[0];
      if (plan.ok || !plan.swap || !first?.ran || first.ok) break;
      if (!(await retries.next(first.logsTail))) break;
      job.excludeDexes = [...retries.excluded];
      try {
        plan = await attempt(job, amt.amountWhole);
      } catch (e) {
        // The failed plan already in hand says more than an error from preparing the next one.
        console.warn('[move plan] swap retry failed:', e instanceof Error ? e.message : String(e));
        break;
      }
    }
    return trace(plan);
  } catch (e) {
    const known = kaminoErrorText(e) ?? (e instanceof PlainError ? e.message : noRoute(e) ? NO_ROUTE_TEXT : null);
    if (known) return trace(failedPlan(known));
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[move plan] failed:', msg);
    return trace(failedPlan(`The move could not be prepared: ${msg.slice(0, 200)}`));
  }
}

interface Packed { built: Built; drafts: Draft[]; price: bigint; tables: Map<string, Draft['tables'][number]> }

type Job = Omit<BuildInput, 'maxAccounts'> & { pool?: Pool };

/** The builder for this kind of move: out of a pool, into a pool, or between the other places. */
function builder(job: Job): (inp: BuildInput) => Promise<Built> {
  if (job.from.protocol === 'raydium-lp') return buildOut;
  if (job.to.protocol === 'raydium-lp') return buildInto;
  return buildGroups;
}

/** True when the move has no swap, so a smaller swap route cannot help it fit. */
const noSwap = (job: Job) => (job.pool ? job.exitBoth === true : job.from.mint === job.to.mint);

async function pack(job: Job): Promise<Packed | string> {
  const { conn, wallet } = job;
  const { blockhash } = await latestBlockhash(conn);
  let tooLarge: string | undefined;
  for (const maxAccounts of noSwap(job) ? [undefined] : ROUTE_SIZES) {
    const built = await builder(job)({ ...job, maxAccounts });
    tooLarge = built.tooLarge;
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
  return tooLarge ?? tooLargeText();
}

async function attempt(job: Job, amountWhole: string): Promise<MovePlan> {
  const { conn, wallet, from, to, amountRaw } = job;
  const preLamports = Number(await solBalanceLamports(conn, wallet));
  const packed = await pack(job);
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
  const many = finals.length > 1;
  const observed = sims[0].postLamports[0] ?? null;
  const priced = await priceCosts({
    from, to, amountRaw, outExpectedRaw: built.outExpectedRaw, swapped: built.swap !== null,
    feeLamports: fees.reduce((s, f) => s + f, 0),
    simulatedFeeLamports: fees[0],
    // For a large pool move the SOL the pool pays or takes is too rough an estimate to tell rent from it.
    observedSolChangeLamports: observed === null || !rentMeasurable(!!built.pool, nativeAfterFirst(built, packed.drafts)) ? null : observed - preLamports,
    // Only the first transaction is simulated, so count the SOL the move sends or brings by its end. For moves
    // outside pools this is expectedNativeLamports(from, to) in one transaction and (from, to in the wallet) in two.
    expectedNativeLamports: nativeAfterFirst(built, packed.drafts),
    allSimulated: !many,
    ...(built.pool ? { usd: { in: built.pool.inUsd, out: built.pool.outUsd, left: built.pool.leftUsd } } : {}),
  });

  const steps = built.groups.map((g, gi) => ({
    kind: g.kind, label: built.labels[gi], tx: Math.max(0, finals.findIndex((d) => d.groups.includes(g))),
  }));
  const warnings = [...built.warnings, ...priced.warnings];
  const manyText = manyTxWarning(built, packed.drafts);
  if (manyText) warnings.push(manyText);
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
    outUsd: priced.outUsd,
    waitsAs: waitsAs(built, packed.drafts),
    ...planExtras(built),
  };
}

/** Sizes of the transactions in a plan, in bytes. For reports and tests. */
export function planBytes(plan: MovePlan): number[] {
  return plan.transactions.map((t) => Buffer.from(t, 'base64').length);
}
