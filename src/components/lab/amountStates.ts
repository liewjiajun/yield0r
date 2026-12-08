// /lab states for the amount box: part of a holding, an amount that is too much, a plan that failed
// for a small amount, and part of a pool share. Typed sample data only; every screen says "sample".
import type { Holding, MovePlan, Portfolio } from "@/lib/types";
import type { Load } from "@/lib/client/load";
import type { LabState } from "./labStates";
import { buildRequest, withAmount, type Destination, type MoveContext } from "@/lib/client/move";
import { MOCK_VENUES, MOCK_WALLET, MOCK_YIELDS } from "@/lib/client/mock";
import { MOCK_PORTFOLIO } from "@/lib/client/mock-wallet";
import { MOCK_LP_HOLDING, MOCK_PLAN_POOL_EXIT, MOCK_POOL, MOCK_POOLS, MOCK_PORTFOLIO_LP } from "@/lib/client/mock-lp";

const ok = <T,>(data: T): Load<T> => ({ state: "ok", data });
const byId = new Map(MOCK_VENUES.map((v) => [v.id, v]));
const kaminoUsdc = MOCK_PORTFOLIO.holdings[2];
const jupUsdc = MOCK_VENUES[0];

function ctx(holding: Holding, to: Destination, amount: string): MoveContext {
  return withAmount({ holding, to, request: buildRequest(MOCK_WALLET, holding, to, byId), practice: false }, amount);
}

const sim = { ran: true, ok: true, unitsConsumed: 171_300, solChange: -0.000105, error: null, logsTail: [] };

/** 500 of the 1,735 USDC on Kamino Lend into Jupiter Lend, in one transaction. */
const PLAN_PART: MovePlan = {
  ok: true,
  steps: [
    { kind: "withdraw", label: "Take 500 USDC out of Kamino Lend", tx: 0 },
    { kind: "deposit", label: "Put 500 USDC into Jupiter Lend", tx: 0 },
  ],
  inAmount: "500", inSymbol: "USDC", outAmountExpected: "500", outAmountMin: "500", outSymbol: "USDC", swap: null,
  costs: { networkFeeSol: 0.000105, rentSol: 0, swapLossUsd: 0, totalUsd: 0.01 },
  transactions: ["sample"], approvals: 1, simulation: [sim], blockhash: "sample", lastValidBlockHeight: 1, warnings: [],
};

/** 5 USDC into the SOL/USDC pool: the engine refuses a move that loses too much at market prices. */
const PLAN_SMALL_FAILED: MovePlan = {
  ok: false, steps: [], inAmount: "", inSymbol: "", outAmountExpected: "", outAmountMin: "", outSymbol: "", swap: null,
  costs: { networkFeeSol: 0, rentSol: 0, swapLossUsd: null, totalUsd: null },
  transactions: [], approvals: 1, simulation: [], blockhash: "", lastValidBlockHeight: 0, warnings: [],
  error: "At market prices this move puts in $5.00 and gets a pool share worth $4.62, which loses too much, so it was not built.",
};

/** 4 of the 10 pool shares out to Jupiter Lend: the exit plan above at four tenths. */
const PLAN_LP_PART: MovePlan = {
  ...MOCK_PLAN_POOL_EXIT,
  steps: [
    { kind: "withdraw", label: "Take 6.3674 SOL and 383.6962 USDC out of the SOL/USDC pool on Raydium", tx: 0 },
    { kind: "swap", label: "Swap 6.3674 SOL for at least 381.76 USDC through Jupiter", tx: 1 },
    { kind: "deposit", label: "Put the USDC into Jupiter Lend", tx: 1 },
  ],
  inAmount: "4", outAmountExpected: "767.39", outAmountMin: "763.55",
  costs: { ...MOCK_PLAN_POOL_EXIT.costs, swapLossUsd: 0.15, totalUsd: 0.18 },
  outUsd: 767.31,
  lp: { ...MOCK_PLAN_POOL_EXIT.lp!, a: { ...MOCK_PLAN_POOL_EXIT.lp!.a, amount: "6.3356" }, b: { ...MOCK_PLAN_POOL_EXIT.lp!.b, amount: "381.7778" }, shareUsd: 767.39 },
};

const part = ctx(kaminoUsdc, { kind: "venue", venue: jupUsdc }, "500");
const small = ctx(kaminoUsdc, { kind: "pool", pool: MOCK_POOL }, "5");
const lpPart = ctx(MOCK_LP_HOLDING, { kind: "venue", venue: jupUsdc }, "4");
const base = { yields: ok(MOCK_YIELDS), wallet: ok(MOCK_PORTFOLIO) as Load<Portfolio>, pools: MOCK_POOLS };
const lpBase = { ...base, wallet: ok(MOCK_PORTFOLIO_LP) as Load<Portfolio> };

export const AMOUNT_STATES: LabState[] = [
  { id: "amount-plan", label: "Amount: 500 of 1,735 USDC", ...base, move: { phase: { k: "plan", plan: PLAN_PART }, ctx: part } },
  { id: "amount-error", label: "Amount: more than the holding", ...base, move: { phase: { k: "plan", plan: PLAN_PART }, ctx: part }, amountDraft: "2,000" },
  { id: "amount-failed", label: "Amount: 5 USDC loses too much", ...base, move: { phase: { k: "plan", plan: PLAN_SMALL_FAILED }, ctx: small } },
  { id: "amount-lp", label: "Amount: 4 of 10 pool shares", ...lpBase, move: { phase: { k: "plan", plan: PLAN_LP_PART }, ctx: lpPart } },
];
