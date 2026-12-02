// Jupiter Lend Earn: vault rates and sizes, and a wallet's positions.
// Rates: `totalRate supplyRate rewardsRate` are "in 1e4 decimals" (389 = 3.89%), per
// https://developers.jup.ag/docs/api-reference/lend/earn/tokens. The docs do not say whether the
// number is simple or compounded. We treat it as simple and compound it daily, and the rate's
// `source` says so. Checked on 3 Dec 2026 at 06:03 SGT: for all 8 vaults the APY on Jupiter's own
// page (jup.ag/lend/earn) equalled the API number compounded daily, to two decimals
// (for example USDGO 898 gives 9.39%, USDC 388 gives 3.96%). DefiLlama does the same.
import { aprToApy } from '../math';
import type { Rate, TokenInfo } from '../types';
import { cached } from './cache';
import { getJson } from './http';
import { regToken, tokenInfo } from './prices';

export const JUP_LITE = 'https://lite-api.jup.ag';
export const JUP_LEND_URL = 'https://jup.ag/lend/earn';
export const JUP_RATE_SOURCE = 'Jupiter Lend API, yearly rate compounded daily by yield0r';

export interface JupEarnToken {
  address: string;               // the receipt coin (jlUSDC)
  name: string;
  symbol: string;
  decimals: number;
  assetAddress: string;
  asset: { address: string; name?: string; symbol: string; decimals: number; price?: string; logoUrl?: string; coingeckoId?: string | null };
  totalAssets: string;
  convertToAssets: string;
  rewardsRate: string;
  supplyRate: string;
  totalRate: string;
}

export interface JupVault {
  assetMint: string;
  deposit: TokenInfo;
  receipt: TokenInfo;
  rate: Rate;
  aprPct: number;                // Jupiter's own number, before compounding
  tvlUsd: number | null;         // totalAssets at Jupiter's own asset price
  assetsPerShare: number | null; // underlying coins for one receipt coin
}

const pct = (s: string): number => Number(s) / 100;

export function parseEarnTokens(rows: JupEarnToken[], at: string): JupVault[] {
  const out: JupVault[] = [];
  for (const r of rows) {
    const total = pct(r.totalRate), rewards = pct(r.rewardsRate);
    if (!Number.isFinite(total) || !r.assetAddress) continue;
    const apy = aprToApy(total);
    const rewardApy = total > 0 && Number.isFinite(rewards) ? (apy * rewards) / total : 0;
    const reg = regToken(r.assetAddress);
    const deposit: TokenInfo = reg
      ? tokenInfo(reg, r.asset.logoUrl)
      : { mint: r.assetAddress, symbol: r.asset.symbol, name: r.asset.name ?? r.asset.symbol, decimals: r.asset.decimals, family: 'OTHER', coingeckoId: r.asset.coingeckoId ?? null };
    const receipt: TokenInfo = { mint: r.address, symbol: r.symbol, name: r.name.replace(/\s+/g, ' ').trim(), decimals: r.decimals, family: deposit.family, coingeckoId: null };
    const price = Number(r.asset.price);
    const assets = Number(r.totalAssets) / Math.pow(10, r.asset.decimals);
    const perShare = Number(r.convertToAssets) / Math.pow(10, r.asset.decimals);
    out.push({
      assetMint: r.assetAddress,
      deposit,
      receipt,
      aprPct: total,
      rate: { apy, baseApy: apy - rewardApy, rewardApy, apy30dMean: null, method: 'protocol', source: JUP_RATE_SOURCE, at },
      tvlUsd: Number.isFinite(price) && price > 0 && Number.isFinite(assets) ? assets * price : null,
      assetsPerShare: Number.isFinite(perShare) && perShare > 0 ? perShare : null,
    });
  }
  return out;
}

export interface JupVaults { vaults: JupVault[]; at: string }

export function fetchJupVaults(): Promise<JupVaults> {
  return cached('jup:earn-tokens', 60_000, async () => {
    const rows = await getJson<JupEarnToken[]>(`${JUP_LITE}/lend/v1/earn/tokens`, { timeoutMs: 6000 });
    const at = new Date().toISOString();
    return { vaults: parseEarnTokens(rows, at), at };
  });
}

export interface JupPosition {
  assetMint: string;
  receiptMint: string;
  shares: string;                // receipt coins, smallest unit
  underlyingAssets: string;      // asset coins, smallest unit
  decimals: number;              // asset decimals
}

interface PositionRow { token: JupEarnToken; shares: string; underlyingAssets: string }

export function parsePositions(rows: PositionRow[]): JupPosition[] {
  return rows
    .filter((r) => r.token && /^\d+$/.test(r.underlyingAssets ?? '') && BigInt(r.underlyingAssets) > BigInt(0))
    .map((r) => ({
      assetMint: r.token.assetAddress,
      receiptMint: r.token.address,
      shares: r.shares,
      underlyingAssets: r.underlyingAssets,
      decimals: r.token.asset.decimals,
    }));
}

/** One row per vault the wallet holds. Empty vaults are dropped. */
export async function fetchJupPositions(wallet: string): Promise<JupPosition[]> {
  const rows = await getJson<PositionRow[]>(`${JUP_LITE}/lend/v1/earn/positions?users=${wallet}`, { timeoutMs: 8000 });
  return parsePositions(rows);
}
