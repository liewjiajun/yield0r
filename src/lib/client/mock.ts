// Sample data for /lab only. Every screen that shows it says "sample". Never import this on the real page.
import type { RiskFlag, TokenInfo, Venue, YieldsResponse } from "@/lib/types";

const AT = "2026-12-03T03:00:00Z";

export const T: Record<string, TokenInfo> = {
  SOL: { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", name: "Solana", decimals: 9, family: "SOL", coingeckoId: "solana" },
  JitoSOL: { mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", symbol: "JitoSOL", name: "Jito Staked SOL", decimals: 9, family: "SOL", coingeckoId: "jito-staked-sol" },
  JupSOL: { mint: "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", symbol: "JupSOL", name: "Jupiter Staked SOL", decimals: 9, family: "SOL", coingeckoId: "jupiter-staked-sol" },
  mSOL: { mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", symbol: "mSOL", name: "Marinade staked SOL", decimals: 9, family: "SOL", coingeckoId: "msol" },
  USDC: { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin", decimals: 6, family: "USD", coingeckoId: "usd-coin" },
  USDS: { mint: "USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA", symbol: "USDS", name: "USDS", decimals: 6, family: "USD", coingeckoId: "usds" },
  USDT: { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT", name: "Tether", decimals: 6, family: "USD", coingeckoId: "tether" },
  cbBTC: { mint: "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", symbol: "cbBTC", name: "Coinbase Wrapped BTC", decimals: 8, family: "OTHER", coingeckoId: "coinbase-wrapped-btc" },
};

function flag(code: string, level: RiskFlag["level"], text: string, source: string, value: number | null = null): RiskFlag {
  return { code, level, text, value, source };
}

function rate(apy: number, base: number, mean: number | null, source: string, method: "protocol" | "measured" = "protocol") {
  return { apy, baseApy: base, rewardApy: +(apy - base).toFixed(2), apy30dMean: mean, method, source, at: AT };
}

export const MOCK_VENUES: Venue[] = [
  {
    id: `jupiter-lend:${T.USDC.mint}`, protocol: "jupiter-lend", protocolName: "Jupiter Lend", name: "USDC on Jupiter Lend",
    deposit: T.USDC, receipt: { ...T.USDC, symbol: "jlUSDC", name: "Jupiter Lend USDC", mint: "sample-jlusdc" }, family: "USD",
    rate: rate(6.12, 4.4, 4.9, "Jupiter Lend, compounded daily"), measured: null, apyChange1d: 0.41, tvlUsd: 412_000_000,
    actionable: true, url: "https://jup.ag/lend/earn",
    risk: [flag("reward-share", "caution", "Rewards are 28% of this rate and can end at any time.", "Jupiter Lend", 28), flag("peg-low", "info", "USDC's lowest price in 30 days was $0.9996.", "CoinGecko price history, 30 days", 0.9996)],
  },
  {
    id: "kamino-lend:sample-usdc-reserve", protocol: "kamino-lend", protocolName: "Kamino Lend", name: "USDC on Kamino Lend",
    deposit: T.USDC, receipt: null, family: "USD", rate: rate(4.18, 4.18, 4.6, "Kamino Lend"), measured: null, apyChange1d: -0.12,
    tvlUsd: 236_000_000, actionable: true, url: "https://app.kamino.finance", kamino: { market: "sample-market", reserve: "sample-usdc-reserve" },
    risk: [flag("peg-low", "info", "USDC's lowest price in 30 days was $0.9996.", "CoinGecko price history, 30 days", 0.9996)],
  },
  {
    id: `jupiter-lend:${T.USDS.mint}`, protocol: "jupiter-lend", protocolName: "Jupiter Lend", name: "USDS on Jupiter Lend",
    deposit: T.USDS, receipt: null, family: "USD", rate: rate(9.84, 3.1, 5.2, "Jupiter Lend, compounded daily"), measured: null, apyChange1d: 0.02,
    tvlUsd: 3_400_000, actionable: true, url: "https://jup.ag/lend/earn",
    risk: [
      flag("small-pool", "caution", "Only $3.4M is deposited here, so a few large withdrawals can move the rate.", "Jupiter Lend", 3_400_000),
      flag("rate-above-mean", "caution", "Today's 9.84% is well above the 30 day average of 5.20%.", "DefiLlama", 9.84),
      flag("reward-share", "caution", "Rewards are 68% of this rate and can end at any time.", "Jupiter Lend", 68),
      flag("peg-low", "danger", "USDS's lowest price in 30 days was $0.9710.", "CoinGecko price history, 30 days", 0.971),
      flag("can-freeze", "info", "The issuer of USDS can freeze coins in any wallet.", "GeckoTerminal token info", null),
    ],
  },
  {
    id: `lst:${T.JitoSOL.mint}`, protocol: "lst", protocolName: "Jito", name: "JitoSOL staking",
    deposit: T.SOL, receipt: T.JitoSOL, family: "SOL", rate: rate(7.21, 7.21, 7.05, "Measured from CoinGecko price history, 30 days", "measured"),
    measured: rate(7.21, 7.21, 7.05, "Measured from CoinGecko price history, 30 days", "measured"), apyChange1d: null, tvlUsd: 2_100_000_000,
    actionable: true, url: "https://www.jito.network",
    risk: [flag("lst-dip", "info", "JitoSOL's deepest fall against SOL in 30 days was 0.08%.", "CoinGecko price history, 30 days", 0.08), flag("thin-exit", "info", "$48.2M sits in JitoSOL's trading pools.", "GeckoTerminal pools", 48_200_000)],
  },
  {
    id: `lst:${T.mSOL.mint}`, protocol: "lst", protocolName: "Marinade", name: "mSOL staking",
    deposit: T.SOL, receipt: T.mSOL, family: "SOL", rate: rate(6.88, 6.88, 6.9, "Measured from CoinGecko price history, 30 days", "measured"),
    measured: null, apyChange1d: null, tvlUsd: 640_000_000, actionable: true, url: "https://marinade.finance",
    risk: [flag("not-checked", "info", "The dip check did not run because price history was missing.", "CoinGecko", null)],
  },
  {
    id: `jupiter-lend:${T.SOL.mint}`, protocol: "jupiter-lend", protocolName: "Jupiter Lend", name: "SOL on Jupiter Lend",
    deposit: T.SOL, receipt: null, family: "SOL", rate: rate(5.02, 5.02, 4.71, "Jupiter Lend, compounded daily"), measured: null, apyChange1d: 0.3,
    tvlUsd: 180_000_000, actionable: true, url: "https://jup.ag/lend/earn", risk: [],
  },
  {
    id: "kamino-lend:sample-cbbtc", protocol: "kamino-lend", protocolName: "Kamino Lend", name: "cbBTC on Kamino Lend",
    deposit: T.cbBTC, receipt: null, family: "OTHER", rate: rate(0.41, 0.41, 0.38, "Kamino Lend"), measured: null, apyChange1d: 0,
    tvlUsd: 61_000_000, actionable: true, url: "https://app.kamino.finance", kamino: { market: "sample-market", reserve: "sample-cbbtc" }, risk: [],
  },
  {
    id: "watch:sample-pool", protocol: "watch", protocolName: "Drift", name: "USDT on Drift",
    deposit: T.USDT, receipt: null, family: "USD", rate: rate(7.4, 5.1, 7.1, "DefiLlama"), measured: null, apyChange1d: null,
    tvlUsd: 22_000_000, actionable: false, url: "https://defillama.com/yields", risk: [flag("reward-share", "caution", "Rewards are 31% of this rate and can end at any time.", "DefiLlama", 31)],
  },
];

export const MOCK_ATTRIBUTION = [
  { label: "Prices by CoinGecko", url: "https://www.coingecko.com" },
  { label: "Pool data by GeckoTerminal", url: "https://www.geckoterminal.com" },
  { label: "Pool list by DefiLlama", url: "https://defillama.com" },
];

export const MOCK_YIELDS: YieldsResponse = { at: AT, venues: MOCK_VENUES, warnings: [], attribution: MOCK_ATTRIBUTION };

export const MOCK_YIELDS_DOWN: YieldsResponse = {
  at: AT, venues: MOCK_VENUES.filter((v) => v.protocol !== "kamino-lend"),
  warnings: ["Kamino did not answer, so its rates are missing.", "CoinGecko price history is late, so staking rates are not measured yet."],
  attribution: MOCK_ATTRIBUTION,
};

// A random address made once for this sample page. Its key was never kept, and no API is called with it.
export const MOCK_WALLET = "9S7dStxYsPwGdDWdSLPtxoUv8ndMcTuxE8dFdMufkqy4";
