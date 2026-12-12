// Every state /lab can show, built from the typed sample data.
import type { Portfolio, YieldsResponse } from "@/lib/types";
import type { Load } from "@/lib/client/load";
import type { Destination, MoveContext, MovePhase } from "@/lib/client/move";
import { MOCK_VENUES, MOCK_WALLET, MOCK_YIELDS, MOCK_YIELDS_DOWN } from "@/lib/client/mock";
import { MOCK_POOL } from "@/lib/client/mock-lp";
import {
  MOCK_PLAN_FAILED, MOCK_PLAN_ONE, MOCK_PLAN_RESTAKE, MOCK_PLAN_TWO, MOCK_PORTFOLIO, MOCK_PORTFOLIO_BEST, MOCK_PORTFOLIO_EMPTY,
  MOCK_PORTFOLIO_RESTAKE, MOCK_RESTAKE_VENUES, MOCK_SIGNATURE, MOCK_YIELDS_RESTAKE,
} from "@/lib/client/mock-wallet";
import { buildRequest } from "@/lib/client/move";
import type { LpPool } from "@/lib/lp-types";
import type { Holding } from "@/lib/types";
import { POOL_STATES } from "./poolStates";
import { AMOUNT_STATES } from "./amountStates";
import { SIMPLE_STATES } from "./simpleStates";

export interface LabState {
  id: string;
  label: string;
  yields: Load<YieldsResponse>;
  wallet: Load<Portfolio> | null;
  move?: { phase: MovePhase; ctx: MoveContext };
  /** The "Where to?" step open for this holding. */
  whereTo?: Holding;
  /** Pools for "Where to?" and All rates. Left out means none. */
  pools?: LpPool[];
  /** What the amount field holds when it is not the planned amount. */
  amountDraft?: string;
  /** "Move what?" open for this place. */
  moveWhat?: Destination;
  /** The line "Move here" leaves in the wallet box when no wallet is loaded. */
  hint?: string;
}

const ok = <T,>(data: T): Load<T> => ({ state: "ok", data });
const byId = new Map(MOCK_VENUES.map((v) => [v.id, v]));
const [usdcIdle, , kaminoUsdc] = MOCK_PORTFOLIO.holdings;

function ctx(practice: boolean, two: boolean): MoveContext {
  const holding = two ? kaminoUsdc : usdcIdle;
  const venue = two ? MOCK_VENUES[2] : MOCK_VENUES[0];
  const suggestion = MOCK_PORTFOLIO.suggestions.find((s) => s.holdingId === holding.id && s.venueId === venue.id) ?? MOCK_PORTFOLIO.suggestions[0];
  return { holding, to: { kind: "venue", venue }, suggestion: { ...suggestion, apyGain: venue.rate.apy - holding.currentApy }, request: buildRequest(MOCK_WALLET, holding, venue, byId), practice };
}

const full = { yields: ok(MOCK_YIELDS), wallet: ok(MOCK_PORTFOLIO) };
// day.volumeFee from the same raydium-pool-info.json snapshot as MOCK_POOL. Keep the weekly sample too.
const dailyPools = [{ ...MOCK_POOL, fee24hUsd: 5338.102519031424 }];

// Restake: JitoSOL already staked moves to JupSOL, which measures higher. Mirrors a real simulated plan.
const restakeById = new Map(MOCK_YIELDS_RESTAKE.venues.map((v) => [v.id, v]));
const restake = (() => {
  const holding = MOCK_PORTFOLIO_RESTAKE.holdings[0];
  const venue = MOCK_RESTAKE_VENUES[1];
  const suggestion = MOCK_PORTFOLIO_RESTAKE.suggestions[0];
  return { holding, to: { kind: "venue", venue }, suggestion, request: buildRequest(MOCK_WALLET, holding, venue, restakeById), practice: false } satisfies MoveContext;
})();
const reFull = { yields: ok(MOCK_YIELDS_RESTAKE), wallet: ok(MOCK_PORTFOLIO_RESTAKE) };
const reSig = MOCK_SIGNATURE.replace("5h3v", "4Rst");
const sig2 = MOCK_SIGNATURE.replace("5h3v", "3Kq9");

export const LAB_STATES: LabState[] = [
  { id: "loading", label: "Loading", yields: { state: "loading" }, wallet: null },
  { id: "error", label: "Rates failed", yields: { state: "error", error: "The yield0r server did not answer. Check your connection and try again." }, wallet: null },
  { id: "down", label: "Sources down", yields: ok(MOCK_YIELDS_DOWN), wallet: null },
  { id: "nowallet", label: "No wallet", yields: ok(MOCK_YIELDS), wallet: null },
  { id: "walletload", label: "Reading wallet", yields: ok(MOCK_YIELDS), wallet: { state: "loading" } },
  { id: "empty", label: "Empty wallet", yields: ok(MOCK_YIELDS), wallet: ok(MOCK_PORTFOLIO_EMPTY) },
  { id: "holdings", label: "Three holdings", ...full, pools: dailyPools },
  { id: "best", label: "Nothing better", yields: ok(MOCK_YIELDS), wallet: ok(MOCK_PORTFOLIO_BEST), pools: dailyPools },
  { id: "planning", label: "Planning", ...full, move: { phase: { k: "planning" }, ctx: ctx(false, false) } },
  { id: "plan1", label: "Plan, 1 transaction", ...full, move: { phase: { k: "plan", plan: MOCK_PLAN_ONE }, ctx: ctx(false, false) } },
  { id: "plan2", label: "Plan, 2 transactions", ...full, move: { phase: { k: "plan", plan: MOCK_PLAN_TWO }, ctx: ctx(false, true) } },
  { id: "practice", label: "Practice run", ...full, move: { phase: { k: "plan", plan: MOCK_PLAN_TWO }, ctx: ctx(true, true) } },
  { id: "planfail", label: "Plan failed", ...full, move: { phase: { k: "plan", plan: MOCK_PLAN_FAILED }, ctx: ctx(false, false) } },
  { id: "requote", label: "Price moved", ...full, move: { phase: { k: "requote", plan: { ...MOCK_PLAN_TWO, outAmountMin: "1718.02" }, shownMin: "1725.45" }, ctx: ctx(false, true) } },
  { id: "wallet", label: "Waiting for wallet", ...full, move: { phase: { k: "wallet", plan: MOCK_PLAN_TWO }, ctx: ctx(false, true) } },
  { id: "sending", label: "Sending 1 of 2", ...full, move: { phase: { k: "sending", plan: MOCK_PLAN_TWO, i: 0, landed: 0, sigs: [] }, ctx: ctx(false, true) } },
  { id: "landed", label: "Landed 1 of 2", ...full, move: { phase: { k: "sending", plan: MOCK_PLAN_TWO, i: 0, landed: 1, sigs: [MOCK_SIGNATURE] }, ctx: ctx(false, true) } },
  { id: "done", label: "Done", ...full, move: { phase: { k: "done", plan: MOCK_PLAN_TWO, sigs: [MOCK_SIGNATURE, sig2] }, ctx: ctx(false, true) } },
  { id: "partial", label: "Second part failed", ...full, move: { phase: { k: "partial", plan: MOCK_PLAN_TWO, sigs: [MOCK_SIGNATURE], error: "Blockhash expired." }, ctx: ctx(false, true) } },
  { id: "failed", label: "Maxx failed", ...full, move: { phase: { k: "failed", plan: MOCK_PLAN_ONE, sigs: [], error: "The maxx did not land. Solana did not accept it. Nothing moved." }, ctx: ctx(false, false) } },
  { id: "rejected", label: "Rejected in wallet", ...full, move: { phase: { k: "rejected", plan: MOCK_PLAN_ONE }, ctx: ctx(false, false) } },
  { id: "restake-holdings", label: "Restake: staked JitoSOL", ...reFull },
  { id: "restake-planning", label: "Restake: planning", ...reFull, move: { phase: { k: "planning" }, ctx: restake } },
  { id: "restake-plan", label: "Restake: plan", ...reFull, move: { phase: { k: "plan", plan: MOCK_PLAN_RESTAKE }, ctx: restake } },
  { id: "restake-wallet", label: "Restake: waiting for wallet", ...reFull, move: { phase: { k: "wallet", plan: MOCK_PLAN_RESTAKE }, ctx: restake } },
  { id: "restake-sending", label: "Restake: sending", ...reFull, move: { phase: { k: "sending", plan: MOCK_PLAN_RESTAKE, i: 0, landed: 0, sigs: [] }, ctx: restake } },
  { id: "restake-done", label: "Restake: done", ...reFull, move: { phase: { k: "done", plan: MOCK_PLAN_RESTAKE, sigs: [reSig] }, ctx: restake } },
  ...POOL_STATES,
  ...AMOUNT_STATES,
  ...SIMPLE_STATES,
];
