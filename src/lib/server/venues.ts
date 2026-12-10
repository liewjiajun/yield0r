// Builds the board: every venue with its rate, source, time and risk flags (SPEC "Venues").
// Each builder is pure apart from cache reads; `buildYields` fetches and assembles.
import type { Attribution, Rate, RiskFlag, Venue, YieldsResponse } from '../types';
import { cacheMeta, lastValue, withDeadline } from './cache';
import { CG_ATTRIBUTION } from './coingecko';
import { GT_ATTRIBUTION, peekTokenInfo, peekTokenPools } from './geckoterminal';
import { fetchJupVaults, JUP_LEND_URL, type JupVault, type JupVaults } from './jupiterLend';
import { JUP_PRICE_ATTRIBUTION } from './jupiterPrice';
import { fetchKaminoMarketName, fetchKaminoReserves, KAMINO_MAIN, kaminoUrl, listedReserves, type KaminoReserve, type KaminoReserves } from './kamino';
import { fetchLlama, LLAMA_ATTRIBUTION, llamaJupiter, llamaKamino, llamaPoolUrl, llamaStaking, llamaStakingRate, LLAMA_STAKING_SOURCE, projectName, watchRows, type LlamaData, type LlamaRow } from './llama';
import { getChart, MAX_SANE_APY, MEASURED_SOURCE, MIN_SANE_APY, peekChart, peekStake, r2Floor, SOL_CG_ID, type StakeResult } from './lst';
import { REGISTRY, regToken, tokenInfo, WSOL, type RegToken } from './prices';
import { coinFlags, exitUsdOf, lstDipFlag, missingFlag, notChecked, rateAboveMeanFlag, rewardShareFlag, smallPoolFlag, stakingActionable } from './risk';

export const ATTRIBUTION: Attribution[] = [
  CG_ATTRIBUTION,
  GT_ATTRIBUTION,
  JUP_PRICE_ATTRIBUTION,
  LLAMA_ATTRIBUTION,
  { label: 'Rates from Jupiter Lend', url: JUP_LEND_URL },
  { label: 'Rates from Kamino Lend', url: 'https://kamino.com' },
];

const SOL = regToken(WSOL)!;

/** Staking coins we can measure: in the registry, `isLst`, with a CoinGecko id. */
export const STAKING_COINS: RegToken[] = REGISTRY.tokens.filter((t) => t.isLst && t.coingeckoId);

/** Asks for the slow data in the order it matters; the background queue then works through it. */
export function warm(): void {
  peekChart(SOL_CG_ID);
  for (const t of STAKING_COINS) peekChart(t.coingeckoId!);
  for (const t of REGISTRY.tokens) if (t.family === 'USD' && t.coingeckoId) peekChart(t.coingeckoId);
  for (const t of STAKING_COINS) peekTokenPools(t.mint);
  for (const t of REGISTRY.tokens) peekTokenInfo(t.mint);
  for (const t of REGISTRY.tokens) if (!t.isLst && t.mint !== WSOL) peekTokenPools(t.mint);
}

function rateFlags(rate: Rate, tvlUsd: number | null, tvlSource: string, missing: string[]): RiskFlag[] {
  const out: RiskFlag[] = [];
  const r = rewardShareFlag(rate);
  if (r) out.push(r);
  if (rate.apy30dMean === null) missing.push('the 30 day average rate');
  else {
    const m = rateAboveMeanFlag(rate.apy, rate.apy30dMean);
    if (m) out.push(m);
  }
  const s = smallPoolFlag(tvlUsd, tvlSource);
  if (s) out.push(s);
  return out;
}

/** Staking yield and lending yield together: (1 + a)(1 + b) - 1, in percent. */
export const stack = (aPct: number, bPct: number) => ((1 + aPct / 100) * (1 + bPct / 100) - 1) * 100;

export function measuredRate(m: StakeResult): Rate | null {
  if (!m.growth) return null;
  return { apy: m.growth.apy, baseApy: m.growth.apy, rewardApy: 0, apy30dMean: null, method: 'measured', source: MEASURED_SOURCE, at: m.at };
}

/** Flags from a staking measurement: the dip, and a `not-checked` when the fit is not trusted. */
function stakeFlags(symbol: string, m: StakeResult | undefined): RiskFlag[] {
  if (!m) {
    return [
      lstDipFlag(symbol, undefined),
      notChecked(`The staking rate of ${symbol} is still being measured from 60 days of CoinGecko prices (about 1,440 hourly points) and appears on a later refresh.`, MEASURED_SOURCE),
    ];
  }
  const out = [lstDipFlag(symbol, m.dipPct, m.dipPoints)];
  if (!m.trusted) {
    out.push(notChecked(`The measured staking rate of ${symbol} is not used because ${m.problem}.`, MEASURED_SOURCE, m.staleDays ?? (m.growth ? r2Floor(m.growth.r2) : null)));
  }
  return out;
}

function finish(risk: RiskFlag[], missing: string[]): RiskFlag[] {
  const mf = missingFlag(missing);
  return mf ? [...risk, mf] : risk;
}

export function jupiterVenue(v: JupVault, llama: LlamaRow | undefined): Venue {
  const missing: string[] = [];
  const rate: Rate = { ...v.rate, apy30dMean: llama?.apyMean30d ?? null };
  const reg = regToken(v.assetMint);
  const risk = [...rateFlags(rate, v.tvlUsd, 'Jupiter Lend API', missing), ...(reg ? coinFlags(reg, missing) : [])];
  return {
    id: `jupiter-lend:${v.assetMint}`, protocol: 'jupiter-lend', protocolName: 'Jupiter Lend',
    name: `${v.deposit.symbol} on Jupiter Lend`, deposit: v.deposit, receipt: v.receipt, family: v.deposit.family,
    rate, measured: null, apyChange1d: llama?.apyPct1D ?? null, tvlUsd: v.tvlUsd,
    actionable: reg !== undefined, url: JUP_LEND_URL, risk: finish(risk, missing),
  };
}

/**
 * A Kamino reserve. For a staking coin the user also keeps its staking yield, so the ranked rate is
 * the measured staking rate stacked with Kamino's supply rate, when the measurement is trusted.
 */
export function kaminoVenue(r: KaminoReserve, llama: LlamaRow | undefined): Venue | null {
  const reg = regToken(r.mint);
  if (!reg) return null;
  const missing: string[] = [];
  let rate: Rate = { ...r.rate, apy30dMean: llama?.apyMean30d ?? null };
  const risk = rateFlags(rate, r.tvlUsd, 'Kamino Lend API', missing);
  let measured: Rate | null = null;
  let stakeUnknown = reg.isLst && !reg.coingeckoId;      // a staking coin we cannot measure at all
  if (reg.isLst && reg.coingeckoId) {
    const m = peekStake(reg.coingeckoId);
    risk.push(...stakeFlags(reg.symbol, m));
    measured = m ? measuredRate(m) : null;
    stakeUnknown = !(m && measured && m.trusted);
    if (m && measured && m.trusted) {
      const total = stack(measured.apy, r.rate.apy);
      rate = {
        apy: total, baseApy: total, rewardApy: 0, apy30dMean: null, method: 'measured',
        source: `Staking yield from ${MEASURED_SOURCE}, plus Kamino Lend API supply rate`,
        at: measured.at > r.rate.at ? measured.at : r.rate.at,
      };
    }
  }
  risk.push(...coinFlags(reg, missing));
  return {
    id: `kamino-lend:${r.reserve}`, protocol: 'kamino-lend', protocolName: 'Kamino Lend',
    name: `${reg.symbol} on Kamino Lend`, deposit: tokenInfo(reg), receipt: null, family: reg.family,
    rate, measured, apyChange1d: llama?.apyPct1D ?? null, tvlUsd: r.tvlUsd,
    actionable: !reg.isLst || stakingActionable(reg, exitUsdOf(reg.mint)), url: kaminoUrl(r.market, r.reserve), kamino: { market: r.market, reserve: r.reserve }, risk: finish(risk, missing),
    ...(stakeUnknown ? { rateUnknown: true } : {}),
  };
}

/**
 * A staking coin: deposit SOL, hold the coin. The rate is our own measurement when it is trusted.
 * Otherwise DefiLlama's 30 day average for the coin's own staking row is shown (owner's decision,
 * 10 Dec 2026), when it passes `llamaStakingRate`. With neither, the venue is marked `rateUnknown`
 * (its `rate.apy` is a placeholder 0 that is never shown, ranked or suggested), and a flag says why.
 * A coin that came in only through CoinGecko's category is compare only until its counted pool depth
 * is known and at least $1M.
 */
export function stakingVenue(t: RegToken, llama: LlamaRow | undefined, website: string | null, llamaAt: string | null): Venue {
  const m = peekStake(t.coingeckoId!);
  const missing: string[] = [];
  const measured = m ? measuredRate(m) : null;
  const usable = measured !== null && m!.trusted;
  const mean = usable || llamaAt === null ? null : llamaStakingRate(llama, MIN_SANE_APY, MAX_SANE_APY);
  const rate: Rate = usable
    ? { ...measured, apy30dMean: null }
    : mean !== null
      ? { apy: mean, baseApy: mean, rewardApy: 0, apy30dMean: mean, method: 'protocol', source: LLAMA_STAKING_SOURCE, at: llamaAt! }
      : { apy: 0, baseApy: 0, rewardApy: 0, apy30dMean: null, method: 'measured', source: MEASURED_SOURCE, at: m?.at ?? new Date().toISOString() };
  const risk = [...stakeFlags(t.symbol, m), ...coinFlags(t, missing)];
  if (mean !== null) {
    risk.push(notChecked(`The staking rate shown for ${t.symbol} is DefiLlama's 30 day average, ${mean.toFixed(2)}%, because CoinGecko's price history could not give one.`, 'DefiLlama', mean));
  }
  const issuer = t.name.replace(/\s*staked sol\b.*$/i, '').trim() || t.symbol;
  return {
    id: `lst:${t.mint}`, protocol: 'lst', protocolName: issuer,
    name: `${t.symbol} staking`, deposit: tokenInfo(SOL), receipt: tokenInfo(t), family: 'SOL',
    rate, measured, apyChange1d: null, tvlUsd: m?.marketCapUsd ?? llama?.tvlUsd ?? null,
    actionable: stakingActionable(t, exitUsdOf(t.mint)), url: website ?? `https://www.coingecko.com/en/coins/${t.coingeckoId}`, risk: finish(risk, missing),
    ...(usable || mean !== null ? {} : { rateUnknown: true }),
  };
}

/** A DefiLlama pool listed for comparison only. */
export function watchVenue(r: LlamaRow, at: string): Venue | null {
  const reg = regToken(r.underlyingTokens[0]);
  if (!reg || r.apy === null) return null;
  const name = projectName(r.project);
  const reward = r.apyReward ?? 0;
  const rate: Rate = { apy: r.apy, baseApy: r.apyBase ?? r.apy - reward, rewardApy: reward, apy30dMean: r.apyMean30d, method: 'protocol', source: 'DefiLlama', at };
  const risk: RiskFlag[] = [];
  for (const f of [rewardShareFlag(rate), rateAboveMeanFlag(r.apy, r.apyMean30d), smallPoolFlag(r.tvlUsd, 'DefiLlama')]) if (f) risk.push(f);
  const missing: string[] = [];
  risk.push(...coinFlags(reg, missing));
  const mf = missingFlag(missing);
  if (mf) risk.push(mf);
  return {
    id: `watch:${r.pool}`, protocol: 'watch', protocolName: name,
    name: `${reg.symbol} on ${name}${r.poolMeta ? ` (${r.poolMeta})` : ''}`, deposit: tokenInfo(reg), receipt: null, family: reg.family,
    rate, measured: null, apyChange1d: r.apyPct1D, tvlUsd: r.tvlUsd, actionable: false, url: llamaPoolUrl(r.pool), risk,
  };
}

export const YIELDS_BUDGET_MS = 7000;

const reason = (e: string | undefined, timedOut: boolean) => (timedOut ? 'it did not answer in time' : `it answered with an error (${e ?? 'unknown'})`);
const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16) + ' UTC';

/** Waits for a source up to the budget. Falls back to its last good value and says so in `warnings`. */
async function source<T>(name: string, key: string, p: Promise<T>, ms: number, warnings: string[], loss: string): Promise<T | undefined> {
  const r = await withDeadline(p, ms);
  if (r.value !== undefined) {
    const meta = cacheMeta(key);
    if (meta.stale && meta.error && meta.at) warnings.push(`${name} did not answer just now, so its numbers are from ${hhmm(meta.at)}.`);
    return r.value;
  }
  const old = lastValue<T>(key);
  const meta = cacheMeta(key);
  if (old !== undefined && meta.at) {
    warnings.push(`${name} did not answer just now because ${reason(r.error, r.timedOut)}, so its numbers are from ${hhmm(meta.at)}.`);
    return old;
  }
  warnings.push(`${name} could not be read because ${reason(r.error, r.timedOut)}, so ${loss}.`);
  return undefined;
}

/** The whole board. Answers within the budget with whatever is ready; slow parts arrive on a later call. */
export async function buildYields(budgetMs = YIELDS_BUDGET_MS): Promise<YieldsResponse> {
  warm();
  const warnings: string[] = [];
  // A hosted function stops once it answers, so background fetches never finish there. Wait for the
  // staking price charts within the same budget so the staking rates can be measured on this call.
  const charts = withDeadline(Promise.allSettled([getChart(SOL_CG_ID), ...STAKING_COINS.map((t) => getChart(t.coingeckoId!))]), budgetMs);
  const [jup, kam, llama, marketName] = await Promise.all([
    source<JupVaults>('Jupiter Lend', 'jup:earn-tokens', fetchJupVaults(), budgetMs, warnings, 'Jupiter Lend venues are missing'),
    source<KaminoReserves>('Kamino Lend', `kamino:reserves:${KAMINO_MAIN}`, fetchKaminoReserves(), budgetMs, warnings, 'Kamino Lend venues are missing'),
    source<LlamaData>('DefiLlama', 'llama:solana', fetchLlama(), budgetMs, warnings, '30 day averages, daily changes and the compare-only rows are missing'),
    withDeadline(fetchKaminoMarketName(), budgetMs).then((r) => r.value ?? null),
  ]);
  await charts;
  const rows = llama?.rows ?? [];
  const listedPools = new Set<string>();
  const venues: Venue[] = [];

  for (const v of jup?.vaults ?? []) {
    const l = llamaJupiter(rows, v.assetMint);
    if (l) listedPools.add(l.pool);
    venues.push(jupiterVenue(v, l));
  }
  for (const r of listedReserves(kam?.reserves ?? [])) {
    const l = llamaKamino(rows, marketName, r.mint, r.rate.apy);
    if (l) listedPools.add(l.pool);
    const v = kaminoVenue(r, l);
    if (v) venues.push(v);
  }
  let pending = 0, empty = 0, noisy = 0, fromLlama = 0;
  for (const t of STAKING_COINS) {
    const l = llamaStaking(rows, t.symbol, WSOL);
    if (l) listedPools.add(l.pool);
    const v = stakingVenue(t, l, peekTokenInfo(t.mint)?.website ?? null, llama?.at ?? null);
    venues.push(v);
    const m = peekStake(t.coingeckoId!);
    if (v.rate.source === LLAMA_STAKING_SOURCE) fromLlama++;
    else if (!m) pending++;
    else if (!m.growth || m.staleDays !== null) empty++;
    else if (!m.trusted) noisy++;
  }
  const of = `of ${STAKING_COINS.length} staking`;
  if (fromLlama > 0) warnings.push(`${fromLlama} ${of} rates come from DefiLlama because CoinGecko's price history could not give one.`);
  if (pending > 0) warnings.push(`${pending} ${of} rates are still being measured from CoinGecko price history and will appear on a later refresh.`);
  if (empty > 0) warnings.push(`CoinGecko has no recent price history for ${empty} ${of} coins, and DefiLlama has no usable rate for them, so they are shown as not measured.`);
  if (noisy > 0) warnings.push(`${noisy} ${of} rates were measured, but the result was too noisy to trust and DefiLlama has no usable rate for them, so they are shown as not measured.`);
  if (llama) {
    for (const r of watchRows(rows, (m) => regToken(m) !== undefined, listedPools)) {
      const v = watchVenue(r, llama.at);
      if (v) venues.push(v);
    }
  }
  venues.sort((a, b) => Number(a.rateUnknown ?? false) - Number(b.rateUnknown ?? false) || b.rate.apy - a.rate.apy);
  return { at: new Date().toISOString(), venues, warnings, attribution: ATTRIBUTION };
}
