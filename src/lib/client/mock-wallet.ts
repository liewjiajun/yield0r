// Sample wallets and move plans for /lab. Shown only under a "sample" label.
import type { MovePlan, Portfolio } from "@/lib/types";
import { MOCK_VENUES, MOCK_WALLET, T } from "./mock";

const AT = "2026-12-03T03:00:00Z";

export const MOCK_PORTFOLIO: Portfolio = {
  address: MOCK_WALLET, at: AT, totalUsd: 4_812.4, earningPerYearUsd: 52.26, bestPerYearUsd: 238.9, otherTokens: 2, warnings: [],
  holdings: [
    { id: `wallet:${T.USDC.mint}`, protocol: "wallet", venueId: null, token: T.USDC, amount: "1250.5", amountRaw: "1250500000", priceUsd: 0.9999, usd: 1250.37, priceSource: "CoinGecko", currentApy: 0, earningPerYearUsd: 0 },
    { id: `wallet:${T.SOL.mint}`, protocol: "wallet", venueId: null, token: T.SOL, amount: "12.84", amountRaw: "12840000000", priceUsd: 142.3, usd: 1827.13, priceSource: "CoinGecko", currentApy: 0, earningPerYearUsd: 0 },
    { id: "kamino-lend:sample-usdc-reserve", protocol: "kamino-lend", venueId: "kamino-lend:sample-usdc-reserve", token: T.USDC, amount: "1735", amountRaw: "1735000000", priceUsd: 0.9999, usd: 1734.9, priceSource: "CoinGecko", currentApy: 4.18, earningPerYearUsd: 72.52 },
  ],
  suggestions: [
    { holdingId: `wallet:${T.USDC.mint}`, venueId: MOCK_VENUES[0].id, apyGain: 6.12, extraPerYearUsd: 76.52, sameAsset: true, note: "Same coin, no swap. Your USDC goes into Jupiter Lend." },
    { holdingId: `wallet:${T.USDC.mint}`, venueId: MOCK_VENUES[2].id, apyGain: 9.84, extraPerYearUsd: 123.04, sameAsset: false, note: "This swaps USDC for USDS, so the issuer changes from Circle to Sky." },
    { holdingId: `wallet:${T.SOL.mint}`, venueId: MOCK_VENUES[3].id, apyGain: 7.21, extraPerYearUsd: 131.73, sameAsset: false, note: "This swaps SOL for JitoSOL, which grows against SOL as staking pays." },
    { holdingId: "kamino-lend:sample-usdc-reserve", venueId: MOCK_VENUES[0].id, apyGain: 1.94, extraPerYearUsd: 33.66, sameAsset: true, note: "Same coin, no swap. It leaves Kamino and goes into Jupiter Lend." },
  ],
};

export const MOCK_PORTFOLIO_EMPTY: Portfolio = {
  address: MOCK_WALLET, at: AT, totalUsd: 0, earningPerYearUsd: 0, bestPerYearUsd: 0, holdings: [], suggestions: [], otherTokens: 0, warnings: [],
};

export const MOCK_PORTFOLIO_BEST: Portfolio = {
  ...MOCK_PORTFOLIO, earningPerYearUsd: 238.9, bestPerYearUsd: 238.9, otherTokens: 0,
  holdings: [{ ...MOCK_PORTFOLIO.holdings[2], id: MOCK_VENUES[0].id, protocol: "jupiter-lend", venueId: MOCK_VENUES[0].id, currentApy: 6.12, earningPerYearUsd: 106.18 }],
  suggestions: [],
};

const sim = (ran: boolean) => ({ ran, ok: true, unitsConsumed: ran ? 184_220 : null, solChange: ran ? -0.000105 : null, error: null, logsTail: [] });

export const MOCK_PLAN_ONE: MovePlan = {
  ok: true, steps: [{ kind: "deposit", label: "Put 1,250.5 USDC into Jupiter Lend", tx: 0 }],
  inAmount: "1250.5", inSymbol: "USDC", outAmountExpected: "1250.5", outAmountMin: "1250.5", outSymbol: "USDC", swap: null,
  costs: { networkFeeSol: 0.000105, rentSol: 0.00203928, swapLossUsd: 0, totalUsd: 0.31 },
  transactions: ["sample"], approvals: 1, simulation: [sim(true)], blockhash: "sample", lastValidBlockHeight: 1, warnings: [],
};

export const MOCK_PLAN_TWO: MovePlan = {
  ok: true,
  steps: [
    { kind: "withdraw", label: "Take 1,735 USDC out of Kamino Lend", tx: 0 },
    { kind: "swap", label: "Swap 1,735 USDC for USDS through Jupiter", tx: 0 },
    { kind: "deposit", label: "Put the USDS into Jupiter Lend", tx: 1 },
  ],
  inAmount: "1735", inSymbol: "USDC", outAmountExpected: "1734.12", outAmountMin: "1725.45", outSymbol: "USDS",
  swap: { priceImpactPct: 0.0123, slippageBps: 50, route: ["Meteora DLMM", "Orca Whirlpool"] },
  costs: { networkFeeSol: 0.00021, rentSol: 0.00203928, swapLossUsd: 0.88, totalUsd: 1.21 },
  transactions: ["sample", "sample"], approvals: 1, simulation: [sim(true), sim(false)], blockhash: "sample", lastValidBlockHeight: 1,
  warnings: ["The second transaction cannot be simulated until the first one lands."],
};

export const MOCK_PLAN_FAILED: MovePlan = {
  ...MOCK_PLAN_ONE, ok: false, transactions: [], simulation: [],
  error: "The test run on Solana failed: the wallet does not have enough SOL to pay the network fee. Add about 0.01 SOL and try again.",
};

export const MOCK_SIGNATURE = "5h3vKxSampleSignatureNotRealQ2b8wJmYc9dLr4tPz7uNfE1gHkA6sVxCyBn";
