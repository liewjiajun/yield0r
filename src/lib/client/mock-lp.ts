// Sample pool data for /lab. Shown only under a "sample" label. The SOL/USDC pool's reserves, LP supply,
// size and fee yield are read from test/fixtures/raydium-pool-info.json (Raydium pools/info/ids, the
// 58oQ... AMM v4 pool): mintAmountA 80480.186579116 SOL, mintAmountB 4849599.975705 USDC, lpAmount
// 50557.489784908, tvl 9702023.43, week.feeApr 24.46. Plan amounts are worked out from those reserves.
import type { Holding, MovePlan, Portfolio } from "@/lib/types";
import type { LpPool } from "@/lib/lp-types";
import { MOCK_VENUES, T } from "./mock";
import { MOCK_PORTFOLIO } from "./mock-wallet";

const AT = "2026-12-03T03:00:00Z";
const TVL = 9_702_023.43;
const FEE_APR = 24.46;
const SOL_USD = 4_849_599.975705 / 80_480.186579116; // 60.2583, the pool's own price

export const MOCK_POOL: LpPool = {
  address: "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2",
  dex: "Raydium",
  tokenA: { mint: T.SOL.mint, symbol: "SOL" },
  tokenB: { mint: T.USDC.mint, symbol: "USDC" },
  kind: "full",
  tvlUsd: TVL,
  volume24hUsd: 2_135_241,
  fee24hUsd: null,
  // Worked back from week.feeApr so the sample row reads Raydium's own 24.46%.
  fee7dUsd: (FEE_APR / 100) * TVL * (7 / 365),
  rewardAprPct: 0,
  poolFeePct: 0.25,
  source: "Raydium pool info (sample)",
  sourceUrl: "https://raydium.io/liquidity-pools/",
  at: AT,
  comparison: null,
  move: { lpMint: "8HoQnePLqPj4M7PUDzfw8e3Ymdwgc7NLGnaTUapubyvu", lpDecimals: 9 },
};

/**
 * A pool yield0r cannot maxx into. It must never appear in "Where to?". Its row links to Orca. The address is
 * Orca's SOL/USDC concentrated pool, copied from /api/lps on 10 Dec 2026; its figures are sample.
 */
export const MOCK_POOL_COMPARE: LpPool = {
  ...MOCK_POOL, address: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", dex: "Orca", kind: "concentrated", tvlUsd: 31_000_000, fee7dUsd: 410_000,
  source: "GeckoTerminal (sample)", sourceUrl: "https://www.geckoterminal.com/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", move: undefined,
};

export const MOCK_POOLS: LpPool[] = [MOCK_POOL, MOCK_POOL_COMPARE];

/** 10 LP coins of the 50,557.49 in the pool: 15.9185 SOL and 959.2406 USDC. */
export const MOCK_LP_HOLDING: Holding = {
  id: `raydium-lp:${MOCK_POOL.address}`, protocol: "raydium-lp", venueId: null,
  token: { mint: MOCK_POOL.move!.lpMint, symbol: "SOL/USDC LP", name: "Raydium SOL/USDC pool share", decimals: 9, family: "OTHER", coingeckoId: null },
  amount: "10", amountRaw: "10000000000", priceUsd: 191.85, usd: 1_918.48, priceSource: "CoinGecko",
  currentApy: 0, rateUnknown: true, earningPerYearUsd: null,
  lp: {
    pool: MOCK_POOL.address, dex: "Raydium", feeAprPct: FEE_APR,
    a: { mint: T.SOL.mint, symbol: "SOL", amount: "15.918545" },
    b: { mint: T.USDC.mint, symbol: "USDC", amount: "959.240572" },
  },
};

export const MOCK_PORTFOLIO_LP: Portfolio = {
  ...MOCK_PORTFOLIO,
  totalUsd: MOCK_PORTFOLIO.totalUsd! + MOCK_LP_HOLDING.usd!,
  holdings: [...MOCK_PORTFOLIO.holdings, MOCK_LP_HOLDING],
};

const sim = (ran: boolean) => ({ ran, ok: true, unitsConsumed: ran ? 201_400 : null, solChange: ran ? -0.000105 : null, error: null, logsTail: [] });
const usdcIn = 1735;
const solMin = (usdcIn / 2 / SOL_USD) * 0.995;

/** Lending USDC on Kamino into the SOL/USDC pool: take out, swap half to SOL, add both. Three transactions. */
export const MOCK_PLAN_POOL: MovePlan = {
  ok: true,
  steps: [
    { kind: "withdraw", label: "Take 1,735 USDC out of Kamino Lend", tx: 0 },
    { kind: "swap", label: "Swap 867.5 USDC for at least 14.3244 SOL through Jupiter", tx: 1 },
    { kind: "deposit", label: "Put 14.3244 SOL and 863.1625 USDC into the SOL/USDC pool on Raydium", tx: 2 },
  ],
  inAmount: "1735", inSymbol: "USDC", outAmountExpected: "9.0438", outAmountMin: "8.9985", outSymbol: "SOL/USDC LP",
  swap: { priceImpactPct: 0.0211, slippageBps: 50, route: ["Raydium AMM"] },
  costs: { networkFeeSol: 0.000315, rentSol: 0.00407856, swapLossUsd: 0.41, totalUsd: 0.67 },
  transactions: ["sample", "sample", "sample"], approvals: 1, simulation: [sim(true), sim(false), sim(false)],
  blockhash: "sample", lastValidBlockHeight: 1,
  warnings: ["The second and third transactions cannot be simulated until the first one lands."],
  outUsd: 1_726.32,
  lp: { pool: MOCK_POOL.address, a: { mint: T.SOL.mint, symbol: "SOL", amount: solMin.toFixed(4) }, b: { mint: T.USDC.mint, symbol: "USDC", amount: "863.1625" }, shareUsd: 1_726.32 },
  leftover: [{ symbol: "USDC", amount: "4.3375" }],
  waitsAs: ["in your wallet as USDC", "in your wallet as SOL and USDC", "in the SOL/USDC pool"],
};

/** The pool share above out of the pool and into Jupiter Lend as USDC: take out, swap the SOL, lend. */
export const MOCK_PLAN_POOL_EXIT: MovePlan = {
  ok: true,
  steps: [
    { kind: "withdraw", label: "Take 15.9185 SOL and 959.2406 USDC out of the SOL/USDC pool on Raydium", tx: 0 },
    { kind: "swap", label: "Swap 15.9185 SOL for at least 954.4 USDC through Jupiter", tx: 1 },
    { kind: "deposit", label: "Put the USDC into Jupiter Lend", tx: 1 },
  ],
  inAmount: "10", inSymbol: "SOL/USDC LP", outAmountExpected: "1918.47", outAmountMin: "1908.88", outSymbol: "USDC",
  swap: { priceImpactPct: 0.0198, slippageBps: 50, route: ["Raydium AMM"] },
  costs: { networkFeeSol: 0.00021, rentSol: 0, swapLossUsd: 0.38, totalUsd: 0.41 },
  transactions: ["sample", "sample"], approvals: 1, simulation: [sim(true), sim(false)], blockhash: "sample", lastValidBlockHeight: 1,
  warnings: ["The second transaction cannot be simulated until the first one lands."],
  outUsd: 1_918.28,
  lp: { pool: MOCK_POOL.address, a: { mint: T.SOL.mint, symbol: "SOL", amount: "15.8389" }, b: { mint: T.USDC.mint, symbol: "USDC", amount: "954.4444" }, shareUsd: 1_918.48 },
  waitsAs: ["in your wallet as SOL and USDC", "in Jupiter Lend"],
};

/** Lending USDC on Kamino to JitoSOL staking: take out, swap to JitoSOL. JitoSOL at the sample $77.94. */
export const MOCK_PLAN_CROSS: MovePlan = {
  ok: true,
  steps: [
    { kind: "withdraw", label: "Take 1,735 USDC out of Kamino Lend", tx: 0 },
    { kind: "swap", label: "Swap 1,735 USDC for at least 22.1489 JitoSOL through Jupiter", tx: 0 },
  ],
  inAmount: "1735", inSymbol: "USDC", outAmountExpected: "22.2602", outAmountMin: "22.1489", outSymbol: "JitoSOL",
  swap: { priceImpactPct: 0.0342, slippageBps: 50, route: ["Meteora DLMM", "Whirlpool"] },
  costs: { networkFeeSol: 0.000105, rentSol: 0.00203928, swapLossUsd: 0.62, totalUsd: 0.78 },
  transactions: ["sample"], approvals: 1, simulation: [sim(true)], blockhash: "sample", lastValidBlockHeight: 1, warnings: [],
  outUsd: 1_734.96,
};

export const MOCK_JITO_VENUE = MOCK_VENUES[3];

/** The pool share above taken out as both coins, no swap. outAmount* repeat coin a, as the contract says. */
export const MOCK_PLAN_POOL_BOTH: MovePlan = {
  ok: true,
  steps: [{ kind: "withdraw", label: "Take 15.9185 SOL and 959.2406 USDC out of the SOL/USDC pool on Raydium", tx: 0 }],
  inAmount: "10", inSymbol: "SOL/USDC LP", outAmountExpected: "15.9185", outAmountMin: "15.8389", outSymbol: "SOL", swap: null,
  costs: { networkFeeSol: 0.000105, rentSol: 0, swapLossUsd: null, totalUsd: 0.02 },
  transactions: ["sample"], approvals: 1, simulation: [sim(true)], blockhash: "sample", lastValidBlockHeight: 1, warnings: [],
  outUsd: 1_908.88,
  lp: { pool: MOCK_POOL.address, a: { mint: T.SOL.mint, symbol: "SOL", amount: "15.8389" }, b: { mint: T.USDC.mint, symbol: "USDC", amount: "954.4444" }, shareUsd: 1_918.48 },
  waitsAs: ["in your wallet as SOL and USDC"],
};
