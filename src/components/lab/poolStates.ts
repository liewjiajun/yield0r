// /lab states for "Where to?", moves into and out of a pool, moves across kinds of coin, three
// transactions, and the 90 second wait. Typed sample data only; every screen says "sample".
import type { Holding, MovePlan, Portfolio } from "@/lib/types";
import type { Load } from "@/lib/client/load";
import type { LabState } from "./labStates";
import { buildRequest, type Destination, type MoveContext } from "@/lib/client/move";
import { MOCK_VENUES, MOCK_WALLET, MOCK_YIELDS } from "@/lib/client/mock";
import { MOCK_PORTFOLIO, MOCK_SIGNATURE } from "@/lib/client/mock-wallet";
import {
  MOCK_JITO_VENUE, MOCK_LP_HOLDING, MOCK_PLAN_CROSS, MOCK_PLAN_POOL, MOCK_PLAN_POOL_BOTH, MOCK_PLAN_POOL_EXIT, MOCK_POOL,
  MOCK_POOLS, MOCK_PORTFOLIO_LP,
} from "@/lib/client/mock-lp";

const ok = <T,>(data: T): Load<T> => ({ state: "ok", data });
const byId = new Map(MOCK_VENUES.map((v) => [v.id, v]));
const kaminoUsdc = MOCK_PORTFOLIO.holdings[2];
const jupUsdc = MOCK_VENUES[0];

function ctx(holding: Holding, to: Destination): MoveContext {
  return { holding, to, request: buildRequest(MOCK_WALLET, holding, to, byId), practice: false };
}

const toPool = ctx(kaminoUsdc, { kind: "pool", pool: MOCK_POOL });
const fromPool = ctx(MOCK_LP_HOLDING, { kind: "venue", venue: jupUsdc });
const both = ctx(MOCK_LP_HOLDING, { kind: "both" });
const cross = ctx(kaminoUsdc, { kind: "venue", venue: MOCK_JITO_VENUE });

const sig = (tag: string) => MOCK_SIGNATURE.replace("5h3v", tag);
const base = { yields: ok(MOCK_YIELDS), wallet: ok(MOCK_PORTFOLIO) as Load<Portfolio>, pools: MOCK_POOLS };
const lpBase = { ...base, wallet: ok(MOCK_PORTFOLIO_LP) as Load<Portfolio> };
const plan = (p: MovePlan) => ({ k: "plan" as const, plan: p });

export const POOL_STATES: LabState[] = [
  { id: "where-to", label: "Where to? (lending USDC)", ...base, whereTo: kaminoUsdc },
  { id: "where-to-lp", label: "Where to? (pool share)", ...lpBase, whereTo: MOCK_LP_HOLDING },
  { id: "holdings-lp", label: "Wallet with a pool share", ...lpBase },
  { id: "pool-plan", label: "Plan: USDC into a pool, 3 transactions", ...base, move: { phase: plan(MOCK_PLAN_POOL), ctx: toPool } },
  { id: "pool-exit-plan", label: "Plan: pool share to Jupiter Lend", ...lpBase, move: { phase: plan(MOCK_PLAN_POOL_EXIT), ctx: fromPool } },
  { id: "pool-both-plan", label: "Plan: take both coins out", ...lpBase, move: { phase: plan(MOCK_PLAN_POOL_BOTH), ctx: both } },
  { id: "cross-plan", label: "Plan: USDC to JitoSOL staking", ...base, move: { phase: plan(MOCK_PLAN_CROSS), ctx: cross } },
  {
    id: "pool-sending", label: "Pool: landed 2 of 3", ...base,
    move: { phase: { k: "sending", plan: MOCK_PLAN_POOL, i: 1, landed: 2, sigs: [sig("1aaa"), sig("2bbb")] }, ctx: toPool },
  },
  {
    id: "pool-partial", label: "Pool: part 2 of 3 landed, 3 failed", ...base,
    move: { phase: { k: "partial", plan: MOCK_PLAN_POOL, sigs: [sig("1aaa"), sig("2bbb")], error: "Blockhash expired." }, ctx: toPool },
  },
  {
    id: "pool-done", label: "Pool: done", ...base,
    move: { phase: { k: "done", plan: MOCK_PLAN_POOL, sigs: [sig("1aaa"), sig("2bbb"), sig("3ccc")] }, ctx: toPool },
  },
  {
    id: "wait-timeout", label: "Stopped waiting (first transaction)", ...base,
    move: { phase: { k: "timeout", plan: MOCK_PLAN_CROSS, sigs: [sig("9zzz")], landed: 0 }, ctx: cross },
  },
  {
    id: "wait-timeout-later", label: "Stopped waiting (part 3 of 3)", ...base,
    move: { phase: { k: "timeout", plan: MOCK_PLAN_POOL, sigs: [sig("1aaa"), sig("2bbb"), sig("3ccc")], landed: 2 }, ctx: toPool },
  },
];
