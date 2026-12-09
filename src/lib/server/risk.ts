// Risk flags (SPEC "Risk flags"). Each rule is a small pure function so it can be tested at its
// thresholds. Every flag is one plain sentence with its number, and says where the number came from.
// The thresholds are yield0r's own choice and the README says so.
import { usd } from '../math';
import type { Rate, RiskFlag, RiskLevel } from '../types';
import { peekTokenInfo, peekTokenPools, type PoolRow } from './geckoterminal';
import { lowestRecent, peekChart } from './lst';
import { regToken, WSOL, type RegToken } from './prices';

export const SRC = {
  chart: 'CoinGecko price history, 30 days',   // the dip and lowest price use the newest 30 of the 60 days fetched
  pools: 'GeckoTerminal trading pools',
  info: 'GeckoTerminal token info',
  llama: 'DefiLlama',
} as const;

/** $31.7M, $2.3B, or $950,000 below a million. */
export function money(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `${n < 0 ? '-' : ''}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${n < 0 ? '-' : ''}$${(a / 1e6).toFixed(1)}M`;
  return usd(n);
}

const pct = (n: number, d = 2) => `${n.toFixed(d)}%`;
const flag = (code: string, level: RiskLevel, text: string, value: number | null, source: string): RiskFlag => ({ code, level, text, value, source });

/** Rewards over 30% of the rate: caution, because rewards can stop. */
export function rewardShareFlag(rate: Rate): RiskFlag | null {
  if (!(rate.apy > 0) || !(rate.rewardApy > 0)) return null;
  const share = (rate.rewardApy / rate.apy) * 100;
  if (share <= 30) return null;
  return flag('reward-share', 'caution',
    `Extra rewards make up ${pct(share, 0)} of this rate (${pct(rate.rewardApy)} of ${pct(rate.apy)}), and rewards can stop at any time.`,
    share, rate.source);
}

/** Today's rate over 1.5 times its 30 day mean and at least 1 point above it: caution. */
export function rateAboveMeanFlag(apy: number, mean: number | null, source: string = SRC.llama): RiskFlag | null {
  if (mean === null || !(mean > 0)) return null;
  if (!(apy > 1.5 * mean && apy - mean >= 1)) return null;
  return flag('rate-above-mean', 'caution',
    `Today's rate of ${pct(apy)} is ${(apy / mean).toFixed(1)} times its 30 day average of ${pct(mean)}, so it may fall back.`,
    apy / mean, source);
}

/** Under $5M deposited: caution. Under $1M: danger. */
export function smallPoolFlag(tvlUsd: number | null, source: string): RiskFlag | null {
  if (tvlUsd === null || tvlUsd >= 5_000_000) return null;
  const level: RiskLevel = tvlUsd < 1_000_000 ? 'danger' : 'caution';
  return flag('small-pool', level,
    `Only ${money(tvlUsd)} is deposited here, so the rate can swing as money moves in or out.`,
    tvlUsd, source);
}

/**
 * A stablecoin's lowest price in 30 days: always shown. Under $0.995 caution, under $0.98 danger.
 * `lowest` undefined means the history has not loaded yet; null means it had no prices.
 */
export function pegFlag(symbol: string, lowest: number | null | undefined): RiskFlag {
  if (lowest === undefined) return notChecked(`The price history of ${symbol} has not loaded yet, so its lowest price over 30 days is not checked.`, SRC.chart);
  if (lowest === null) return notChecked(`CoinGecko returned no prices for ${symbol}, so its lowest price over 30 days is not checked.`, SRC.chart);
  const level: RiskLevel = lowest < 0.98 ? 'danger' : lowest < 0.995 ? 'caution' : 'info';
  return flag('peg-low', level, `The lowest price of ${symbol} in the last 30 days was $${lowest.toFixed(4)}.`, lowest, SRC.chart);
}

/**
 * A staking coin's deepest fall against SOL in 30 days: always shown. Over 1% caution, over 2% danger.
 * The caution line was 0.5% until 10 Dec 2026, when it flagged the five largest staking coins for falls of
 * 0.51% to 0.69%: the noise of two prices sampled at different moments. Only INF (1.41%) was over 1%.
 */
export const LST_DIP_CAUTION_PCT = 1;

export function lstDipFlag(symbol: string, dipPct: number | null | undefined, points?: number): RiskFlag {
  if (dipPct === undefined) return notChecked(`The price history of ${symbol} has not loaded yet, so its falls against SOL over 30 days are not checked.`, SRC.chart);
  if (dipPct === null) {
    const n = points ?? 0;
    return notChecked(`CoinGecko returned ${n} hourly ${n === 1 ? 'price' : 'prices'} for ${symbol} over 30 days, too few to check its falls against SOL.`, SRC.chart, n);
  }
  const level: RiskLevel = dipPct > 2 ? 'danger' : dipPct > LST_DIP_CAUTION_PCT ? 'caution' : 'info';
  return flag('lst-dip', level, `The deepest fall of ${symbol} against SOL in the last 30 days was ${pct(dipPct)}.`, dipPct, SRC.chart);
}

/** Pools older than this count towards exit money. Newer ones may be fakes. */
export const MIN_POOL_AGE_MS = 7 * 86_400_000;

/**
 * USD in a coin's real trading pools. The fake pool trap: a pool counts only when both of its coins
 * are in our registry and it is older than 7 days (a one day old "MONERO / SOL" pool once claimed $2.3B).
 */
export function realPoolsUsd(pools: PoolRow[], isRegistered: (mint: string) => boolean, now = Date.now()): { usd: number; counted: number } {
  let total = 0, counted = 0;
  for (const p of pools) {
    if (!p.baseMint || !p.quoteMint || !isRegistered(p.baseMint) || !isRegistered(p.quoteMint)) continue;
    const created = p.createdAt ? Date.parse(p.createdAt) : NaN;
    if (!Number.isFinite(created) || now - created < MIN_POOL_AGE_MS) continue;
    if (p.reserveUsd === null || !(p.reserveUsd > 0)) continue;
    total += p.reserveUsd;
    counted++;
  }
  return { usd: total, counted };
}

/** Below this much USD in the pools yield0r counts, selling is thin: the `thin-exit` caution. */
export const THIN_EXIT_USD = 1_000_000;

/**
 * Exit money: always shown for a staking coin, and only ever `info` for one, because a staking coin leaves
 * through its stake pool and not through the trading pools counted here. On 10 Dec 2026 selling $250,000
 * of each of the 11 movable staking coins through Jupiter lost under 0.13%, while this count flagged 5.
 * Any other coin: caution under $1M.
 */
export function thinExitFlag(symbol: string, exitUsd: number | null | undefined, isStaking: boolean): RiskFlag | null {
  if (exitUsd === undefined || exitUsd === null) {
    if (!isStaking) return null;
    return notChecked(`The trading pools for ${symbol} have not been checked yet, so how easily it sells is unknown.`, SRC.pools);
  }
  if (exitUsd < THIN_EXIT_USD) {
    return flag('thin-exit', isStaking ? 'info' : 'caution',
      `Only ${money(exitUsd)} sits in the trading pools yield0r counts for ${symbol} (over a week old, paired with a coin on this list, among the first 20 GeckoTerminal lists), so selling a large amount there could move the price.`,
      exitUsd, SRC.pools);
  }
  if (!isStaking) return null;
  return flag('thin-exit', 'info',
    `${money(exitUsd)} sits in the trading pools yield0r counts for ${symbol} (over a week old, paired with a coin on this list, among the first 20 GeckoTerminal lists), so a very large sale there could move the price.`,
    exitUsd, SRC.pools);
}

/** The issuer holds a freeze key: info, with how concentrated the holders are. */
export function freezeFlag(symbol: string, canFreeze: boolean | null | undefined, top10Pct: number | null): RiskFlag | null {
  if (canFreeze !== true) return null;
  const tail = top10Pct !== null ? `; the 10 largest wallets hold ${pct(top10Pct, 1)} of it` : '';
  return flag('can-freeze', 'info', `The issuer of ${symbol} can freeze it in any wallet${tail}.`, top10Pct, SRC.info);
}

export function notChecked(text: string, source: string, value: number | null = null): RiskFlag {
  return flag('not-checked', 'info', text, value, source);
}

export const isDanger = (flags: RiskFlag[]) => flags.some((f) => f.level === 'danger');

const isReg = (mint: string) => regToken(mint) !== undefined;

/** USD in the pools yield0r counts for a coin, or undefined while its pools have not loaded. */
export function exitUsdOf(mint: string): number | undefined {
  const pools = peekTokenPools(mint);
  return pools ? realPoolsUsd(pools, isReg).usd : undefined;
}

/** The registry source tag of coins taken from CoinGecko's "Liquid Staked SOL" category. */
export const CG_CATEGORY_SEEN = 'coingecko:liquid-staked-sol';

/** True for a coin that is in the registry only because CoinGecko's category lists it. */
export const categoryOnly = (t: RegToken) => t.seenIn.length > 0 && t.seenIn.every((s) => s === CG_CATEGORY_SEEN);

/**
 * Whether yield0r offers moves into a staking coin. Coins that came in only through CoinGecko's
 * category need a known pool depth of at least $1M (the `thin-exit` line); until then they are
 * compare only. Every other staking coin is movable, as before.
 */
export function stakingActionable(t: RegToken, exitUsd: number | null | undefined): boolean {
  if (!categoryOnly(t)) return true;
  return typeof exitUsd === 'number' && Number.isFinite(exitUsd) && exitUsd >= THIN_EXIT_USD;
}

/**
 * Flags about the coin itself: lowest price (stablecoins), exit money, freeze key.
 * Data that has not loaded yet is named in `missing` and fetched in the background.
 */
export function coinFlags(t: RegToken, missing: string[]): RiskFlag[] {
  const flags: RiskFlag[] = [];
  if (t.family === 'USD') {
    const chart = t.coingeckoId ? peekChart(t.coingeckoId) : undefined;
    if (chart) flags.push(pegFlag(t.symbol, lowestRecent(chart.prices)));
    else if (t.coingeckoId) missing.push(`the lowest price of ${t.symbol} over 30 days`);
    else flags.push(notChecked(`${t.symbol} has no CoinGecko id, so its lowest price over 30 days cannot be checked.`, SRC.chart));
  }
  if (t.mint !== WSOL) {
    const pools = peekTokenPools(t.mint);
    if (pools) {
      const f = thinExitFlag(t.symbol, realPoolsUsd(pools, isReg).usd, t.isLst);
      if (f) flags.push(f);
    } else missing.push(`the trading pools for ${t.symbol}`);
  }
  const info = peekTokenInfo(t.mint);
  if (info) {
    const f = freezeFlag(t.symbol, info.freezeAuthority, info.top10Pct);
    if (f) flags.push(f);
  } else missing.push(`whether the issuer of ${t.symbol} can freeze it`);
  return flags;
}

/** One `not-checked` flag naming every check that could not run yet, or null when all ran. */
export function missingFlag(missing: string[]): RiskFlag | null {
  if (missing.length === 0) return null;
  const n = missing.length;
  return notChecked(`${n} ${n === 1 ? 'check has' : 'checks have'} not run yet because the data is still loading: ${missing.join('; ')}.`, 'yield0r', n);
}
