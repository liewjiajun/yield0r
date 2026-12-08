// Trading fees and incentives for listed LP rows, from each exchange's own public pool API.
// Read only. Nothing here signs, sends or touches a wallet, and no key is used.
//
// Sources and what their fields mean (checked live on 4 December 2026):
//   Orca    GET https://api.orca.so/v2/solana/pools?addresses=a,b,...   (one call per 50 pools)
//           stats.24h.fees: "Fees earned in USDC" over 24 hours. For fixed fee pools it equalled
//           24 hour volume times feeRate to within 0.1%, so it is the gross fee paid by traders to the
//           pool (the protocol's cut, protocolFeeRate, is inside it), not what one provider earns.
//           feeRate is in hundredths of a basis point: 100 means 0.01%.
//           stats.24h.rewards: incentives paid out over 24 hours, in USDC.
//           stats.7d.fees: the same gross fee over 7 days (checked live on 7 December 2026).
//   Raydium GET https://api-v3.raydium.io/pools/info/ids?ids=a,b,...     (one call per 50 pools)
//           day.volumeFee: 24 hour volume times feeRate, the gross fee paid by traders.
//           day.rewardApr: incentive APR per reward coin, in percent, as Raydium reports it.
//           week.volumeFee: 7 day volume times feeRate (checked live on 7 December 2026).
//           feeRate is a fraction: 0.0025 means 0.25%. An unknown id comes back as null.
// A figure is written only when the exchange returned the exact pool address with the same two coin
// mints as the row, and the figure passes the checks below. Anything else stays null.
// Pool design (kind), set only after that exact match:
//   Orca poolType "whirlpool"                                     -> concentrated
//   Raydium type "Concentrated" on the CLMM program               -> concentrated
//   Raydium type "Standard" on the AMM v4 or the CPMM program      -> full (constant product, full range)
//   any other Raydium program or type (for example the stable AMM) -> other, so no price model applies
import type { LpPool } from '../lp-types';
import { cached } from './cache';
import { getJson, shortUrl } from './http';
import { isPoolAddress } from './lp-candles';
import { regToken } from './prices';

export const ORCA_POOLS_URL = 'https://api.orca.so/v2/solana/pools';
export const RAYDIUM_IDS_URL = 'https://api-v3.raydium.io/pools/info/ids';
export const FEE_BATCH = 50;                 // pool addresses per call
export const MAX_POOLS_PER_DEX = 200;        // at most 4 calls per exchange per refresh
export const FEE_TIMEOUT_MS = 8_000;
export const FEE_TTL_MS = 5 * 60_000;
/** Orca stamps each pool with updatedAt. Older than this and its 24 hour figures are not used. */
export const ORCA_MAX_AGE_MS = 6 * 3_600_000;
/** How far a fixed fee pool's fee dollars may sit from volume times fee rate and still count as gross fees. */
export const FEE_MATCH_TOLERANCE = 0.05;

export interface FieldProvenance {
  source: string;
  sourceUrl: string;
  at: string;                                // when the exchange's figure was read or stamped
  basis: string;                             // what the number is, in plain words
}

export interface LpFeeProvenance {
  kind?: FieldProvenance;
  fee24hUsd?: FieldProvenance;
  fee7dUsd?: FieldProvenance;
  rewardAprPct?: FieldProvenance;
  poolFeePct?: FieldProvenance;
}

export interface LpFeeReport {
  at: string;
  asked: { orca: number; raydium: number };
  returned: { orca: number; raydium: number };
  filled: { kind: number; fee24hUsd: number; fee7dUsd: number; rewardAprPct: number; poolFeePct: number };
  rejected: string[];                        // rows the source returned but that did not match: address and reason
  leftOut: string[];                         // matched rows with a figure left null: address and reason
  errors: string[];                          // calls that failed, host and path only
}

const provenance = new WeakMap<LpPool, LpFeeProvenance>();
let lastReport: LpFeeReport | null = null;

/** Where each fee figure on this row came from, if enrichLpFees filled it. */
export function lpFeeProvenance(pool: LpPool): LpFeeProvenance | undefined {
  return provenance.get(pool);
}

/** Counts from the last enrichLpFees run, for the response's warnings. */
export function lastLpFeeReport(): LpFeeReport | null {
  return lastReport;
}

export type FeeGetter = (url: string, timeoutMs: number) => Promise<unknown>;

const defaultGet: FeeGetter = (url, timeoutMs) => getJson(url, { timeoutMs, retries: 1, retryWaitMs: 1500 });

const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

const sameMints = (a: string, b: string, p: LpPool) =>
  (a === p.tokenA.mint && b === p.tokenB.mint) || (a === p.tokenB.mint && b === p.tokenA.mint);

export const isOrcaRow = (p: LpPool) => /orca|whirlpool/i.test(p.dex);
export const isRaydiumRow = (p: LpPool) => /raydium/i.test(p.dex);

/**
 * A fee figure for a window, only when it fits the window's volume times the fee rate (up to maxRate
 * for an adaptive fee). Same checks as the 24 hour figure. Null otherwise, never zero by default.
 */
export function checkedFee(volume: number | null, fees: number | null, rate: number | null, maxRate = rate): number | null {
  if (fees === null || fees < 0 || volume === null || volume < 0 || rate === null || maxRate === null) return null;
  if (volume === 0) return fees === 0 ? 0 : null;
  const lo = volume * rate * (1 - FEE_MATCH_TOLERANCE);
  const hi = volume * maxRate * (1 + FEE_MATCH_TOLERANCE);
  return fees >= lo && fees <= hi ? fees : null;
}

// ---------- Orca ----------

interface OrcaPool {
  address?: string;
  poolType?: string;
  tokenMintA?: string;
  tokenMintB?: string;
  feeRate?: number;
  adaptiveFeeEnabled?: boolean;
  adaptiveFee?: { maxRate?: number } | null;
  tvlUsdc?: string | null;
  updatedAt?: string;
  stats?: Record<string, { volume?: string | null; fees?: string | null; rewards?: string | null } | undefined>;
  rewards?: { active?: boolean; emissionsPerSecond?: string }[];
}

export interface FeeFill {
  kind: LpPool['kind'];
  fee24hUsd: number | null;
  fee7dUsd?: number | null;                  // gross fees over 7 days, checked the same way as 24 hours
  rewardAprPct: number | null;
  poolFeePct: number | null;
  at: string;
  why: string[];                             // why a figure was left out
}

/** Checks one Orca pool against the row and returns the figures that pass. */
export function readOrcaPool(x: OrcaPool, row: LpPool, now: number): FeeFill | string {
  if (x.address !== row.address) return 'address differs';
  if (x.poolType !== 'whirlpool') return `pool type ${String(x.poolType)} is not a whirlpool`;
  if (!x.tokenMintA || !x.tokenMintB || !sameMints(x.tokenMintA, x.tokenMintB, row)) return 'coin mints differ from the row';
  const kind = 'concentrated' as const;
  const stamped = Date.parse(x.updatedAt ?? '');
  if (!Number.isFinite(stamped)) return { kind, fee24hUsd: null, rewardAprPct: null, poolFeePct: null, at: new Date(now).toISOString(), why: ['no updatedAt time, so no figures are used'] };
  if (now - stamped > ORCA_MAX_AGE_MS) {
    return { kind, fee24hUsd: null, rewardAprPct: null, poolFeePct: null, at: new Date(stamped).toISOString(), why: [`figures are from ${x.updatedAt}, older than 6 hours`] };
  }
  const at = new Date(stamped).toISOString();
  const why: string[] = [];
  const day = x.stats?.['24h'];
  const rate = typeof x.feeRate === 'number' && Number.isFinite(x.feeRate) && x.feeRate >= 0 ? x.feeRate / 1e6 : null;
  const adaptive = x.adaptiveFeeEnabled === true;
  const volume = num(day?.volume);
  const fees = num(day?.fees);

  let fee24hUsd: number | null = null;
  if (fees === null || fees < 0) why.push('no 24 hour fee figure');
  else if (volume === null || volume < 0 || rate === null) why.push('no volume or fee rate to check the fee figure against');
  else if (volume === 0) {
    if (fees === 0) fee24hUsd = 0;
    else why.push('fees reported with no volume');
  } else {
    const base = volume * rate;
    const maxRate = adaptive ? num(x.adaptiveFee?.maxRate) : 0;
    if (maxRate === null) why.push('adaptive fee pool with no maximum rate to check against');
    else {
      const lo = base * (1 - FEE_MATCH_TOLERANCE);
      const hi = volume * (rate + maxRate / 1e6) * (1 + FEE_MATCH_TOLERANCE);
      if (fees >= lo && fees <= hi) fee24hUsd = fees;
      else why.push(`24 hour fees ${fees} do not fit volume ${volume} at the pool's fee rate`);
    }
  }

  // The fee per trade is only a single number when the pool's fee is fixed.
  const poolFeePct = rate !== null && !adaptive ? x.feeRate! / 1e4 : null;
  if (adaptive) why.push('adaptive fee, so no single fee per trade');

  const week = x.stats?.['7d'];
  const maxRate7 = rate === null ? null : adaptive ? (num(x.adaptiveFee?.maxRate) === null ? null : rate + num(x.adaptiveFee?.maxRate)! / 1e6) : rate;
  const fee7dUsd = checkedFee(num(week?.volume), num(week?.fees), rate, maxRate7);
  if (fee7dUsd === null) why.push('no 7 day fee figure that fits volume at the fee rate');

  let rewardAprPct: number | null = null;
  const rewards = num(day?.rewards);
  const tvl = num(x.tvlUsdc);
  const anyActive = (x.rewards ?? []).some((r) => r.active === true && (num(r.emissionsPerSecond) ?? 0) > 0);
  if (rewards === null) why.push(anyActive ? 'active incentives but no 24 hour reward figure' : 'no 24 hour reward figure');
  else if (rewards < 0 || tvl === null || !(tvl > 0)) why.push('no positive Orca TVL to put the reward figure against');
  else rewardAprPct = (rewards / tvl) * 365 * 100;

  return { kind, fee24hUsd, fee7dUsd, rewardAprPct, poolFeePct, at, why };
}

// ---------- Raydium ----------

interface RaydiumWindow { volume?: number; volumeFee?: number; rewardApr?: unknown[] }
export const RAYDIUM_AMM_V4 = '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8';
export const RAYDIUM_CPMM = 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C';
export const RAYDIUM_CLMM = 'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK';

/** The pool design from Raydium's own type and program id. Anything not confirmed is 'other'. */
export function raydiumKind(type: string | undefined, programId: string | undefined): LpPool['kind'] {
  if (type === 'Standard' && (programId === RAYDIUM_AMM_V4 || programId === RAYDIUM_CPMM)) return 'full';
  if (type === 'Concentrated' && programId === RAYDIUM_CLMM) return 'concentrated';
  return 'other';
}

export interface RaydiumPool {
  id?: string;
  type?: string;
  programId?: string;
  pooltype?: unknown;
  mintA?: { address?: string; symbol?: string; decimals?: number };
  mintB?: { address?: string; symbol?: string; decimals?: number };
  lpMint?: { address?: string; decimals?: number } | null;
  lpAmount?: number | string;
  lpPrice?: number | string;
  mintAmountA?: number | string;
  mintAmountB?: number | string;
  tvl?: number | string;
  feeRate?: number;
  hasDynamicFee?: boolean;
  farmOngoingCount?: number;
  day?: RaydiumWindow;
  week?: RaydiumWindow;
}

/**
 * Whether yield0r can build moves into and out of this Raydium pool, and its LP coin when it can.
 * All must hold: when a row is given, the exact address with the same two mints; type Standard on the
 * AMM v4 program exactly (CPMM instructions differ and are not built); pooltype without StablePool;
 * both coins in the registry; and the LP coin's address and decimals present. Otherwise a reason.
 */
export function raydiumMove(x: RaydiumPool, row?: Pick<LpPool, 'address' | 'tokenA' | 'tokenB'>): { lpMint: string; lpDecimals: number } | string {
  const a = x.mintA?.address, b = x.mintB?.address;
  if (!isPoolAddress(x.id)) return 'no pool address';
  if (row && x.id !== row.address) return 'address differs';
  if (!a || !b || a === b || (row && !sameMints(a, b, row as LpPool))) return 'coin mints differ from the row';
  if (x.type !== 'Standard') return `type ${String(x.type)} is not Standard`;
  if (x.programId !== RAYDIUM_AMM_V4) return `program ${String(x.programId)} is not the AMM v4 program`;
  if (!Array.isArray(x.pooltype)) return 'no pooltype list';
  if (x.pooltype.includes('StablePool')) return 'a stable pool';
  if (!regToken(a) || !regToken(b)) return 'a coin is not in the registry';
  const lpMint = x.lpMint?.address, lpDecimals = x.lpMint?.decimals;
  if (!isPoolAddress(lpMint)) return 'no LP coin address';
  if (typeof lpDecimals !== 'number' || !Number.isInteger(lpDecimals) || lpDecimals < 0 || lpDecimals > 18) return 'no LP coin decimals';
  return { lpMint, lpDecimals };
}

export function readRaydiumPool(x: RaydiumPool, row: LpPool, at: string): FeeFill | string {
  if (x.id !== row.address) return 'address differs';
  const a = x.mintA?.address, b = x.mintB?.address;
  if (!a || !b || !sameMints(a, b, row)) return 'coin mints differ from the row';
  const kind = raydiumKind(x.type, x.programId);
  const why: string[] = [];
  if (kind === 'other') why.push(`type ${String(x.type)} on program ${String(x.programId)} is not a confirmed design`);
  const rate = num(x.feeRate);
  const dynamic = x.hasDynamicFee === true;
  const volume = num(x.day?.volume);
  const fees = num(x.day?.volumeFee);

  let fee24hUsd: number | null = null;
  if (fees === null || fees < 0) why.push('no 24 hour fee figure');
  else if (dynamic) why.push('dynamic fee, so the fee figure cannot be checked against one rate');
  else if (volume === null || volume < 0 || rate === null || rate < 0) why.push('no volume or fee rate to check the fee figure against');
  else if (volume === 0) {
    if (fees === 0) fee24hUsd = 0;
    else why.push('fees reported with no volume');
  } else if (Math.abs(fees / (volume * rate) - 1) <= FEE_MATCH_TOLERANCE) fee24hUsd = fees;
  else why.push(`24 hour fees ${fees} do not fit volume ${volume} at fee rate ${rate}`);

  const poolFeePct = rate !== null && rate >= 0 && !dynamic ? rate * 100 : null;
  const fee7dUsd = dynamic ? null : checkedFee(num(x.week?.volume), num(x.week?.volumeFee), rate !== null && rate >= 0 ? rate : null);
  if (fee7dUsd === null) why.push('no 7 day fee figure that fits volume at the fee rate');

  let rewardAprPct: number | null = null;
  const parts = Array.isArray(x.day?.rewardApr) ? x.day!.rewardApr!.map(num) : null;
  if (parts === null || parts.length === 0) why.push('no reward APR entries');
  else if (parts.some((p) => p === null || p < 0)) why.push('a reward APR entry is not a number');
  else {
    const sum = (parts as number[]).reduce((s, p) => s + p, 0);
    // A running farm with every APR at zero is a contradiction, so the figure is not trusted.
    if (sum === 0 && (x.farmOngoingCount ?? 0) > 0) why.push('a farm is running but every reward APR reads zero');
    else rewardAprPct = sum;
  }

  return { kind, fee24hUsd, fee7dUsd, rewardAprPct, poolFeePct, at, why };
}

// ---------- fetching ----------

function chunks<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

async function fetchOrca(addresses: string[], get: FeeGetter, errors: string[]): Promise<Map<string, OrcaPool>> {
  const out = new Map<string, OrcaPool>();
  for (const part of chunks(addresses, FEE_BATCH)) {
    const url = `${ORCA_POOLS_URL}?addresses=${part.join(',')}&size=${part.length}`;
    try {
      const body = (await get(url, FEE_TIMEOUT_MS)) as { data?: OrcaPool[] };
      for (const x of Array.isArray(body?.data) ? body.data : []) if (x?.address) out.set(x.address, x);
    } catch (e) {
      errors.push(`Orca ${shortUrl(url)}: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`);
    }
  }
  return out;
}

async function fetchRaydium(addresses: string[], get: FeeGetter, errors: string[]): Promise<Map<string, RaydiumPool>> {
  const out = new Map<string, RaydiumPool>();
  for (const part of chunks(addresses, FEE_BATCH)) {
    const url = `${RAYDIUM_IDS_URL}?ids=${part.join(',')}`;
    try {
      const body = (await get(url, FEE_TIMEOUT_MS)) as { success?: boolean; msg?: string; data?: (RaydiumPool | null)[] };
      if (body?.success !== true) {
        errors.push(`Raydium ${shortUrl(url)}: ${body?.msg ?? 'answer not marked success'}`);
        continue;
      }
      for (const x of Array.isArray(body.data) ? body.data : []) if (x?.id) out.set(x.id, x);
    } catch (e) {
      errors.push(`Raydium ${shortUrl(url)}: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`);
    }
  }
  return out;
}

const pickAddresses = (pools: LpPool[], test: (p: LpPool) => boolean) =>
  [...new Set(pools.filter(test).map((p) => p.address))].sort().slice(0, MAX_POOLS_PER_DEX);

interface Fetched { at: string; orca: [string, OrcaPool][]; raydium: [string, RaydiumPool][]; errors: string[] }

async function fetchAll(orca: string[], raydium: string[], get: FeeGetter): Promise<Fetched> {
  const errors: string[] = [];
  const at = new Date().toISOString();
  const [o, r] = await Promise.all([fetchOrca(orca, get, errors), fetchRaydium(raydium, get, errors)]);
  return { at, orca: [...o], raydium: [...r], errors };
}

const ORCA_BASIS = {
  kind: "Orca's poolType for this exact address is whirlpool, a concentrated liquidity design.",
  fee: 'Gross trading fees paid by traders to the whole pool over the last 24 hours, as Orca reports them. Not what one provider earns; the protocol share is inside it.',
  fee7d: 'Gross trading fees paid by traders to the whole pool over the last 7 days, as Orca reports them. Not what one provider earns.',
  reward: "Orca's reported incentive dollars for the last 24 hours, over Orca's own TVL for the pool, times 365. Not fees.",
  rate: 'The fixed fee per trade from the pool account, as Orca reports it.',
};
const RAYDIUM_BASIS = {
  kind: "Raydium's pool type and program id for this exact address.",
  fee: 'Gross trading fees paid by traders to the whole pool over the last 24 hours, as Raydium reports them. Not what one provider earns.',
  fee7d: 'Gross trading fees paid by traders to the whole pool over the last 7 days, as Raydium reports them. Not what one provider earns.',
  reward: "The sum of Raydium's reported incentive APRs for the pool over the last day. Not fees.",
  rate: 'The fixed fee per trade, as Raydium reports it.',
};

function apply(row: LpPool, fill: FeeFill, src: { source: string; sourceUrl: string; basis: typeof ORCA_BASIS }, report: LpFeeReport) {
  const prov: LpFeeProvenance = { ...provenance.get(row) };
  const stamp = (basis: string): FieldProvenance => ({ source: src.source, sourceUrl: src.sourceUrl, at: fill.at, basis });
  // The design comes from the exact match itself, so it is set even when the figures are left out.
  if (row.kind !== fill.kind) {
    row.kind = fill.kind;
    if (fill.kind !== 'full') row.comparison = null;   // the price model is for full range constant product only
  }
  prov.kind = stamp(src.basis.kind);
  report.filled.kind++;
  if (fill.why.length) report.leftOut.push(`${row.address}: ${fill.why.join('; ')}`);
  if (fill.fee24hUsd !== null) {
    row.fee24hUsd = fill.fee24hUsd;
    prov.fee24hUsd = stamp(src.basis.fee);
    report.filled.fee24hUsd++;
  }
  if (fill.fee7dUsd !== null && fill.fee7dUsd !== undefined) {
    row.fee7dUsd = fill.fee7dUsd;
    prov.fee7dUsd = stamp(src.basis.fee7d);
    report.filled.fee7dUsd++;
  }
  if (fill.rewardAprPct !== null) {
    row.rewardAprPct = fill.rewardAprPct;
    prov.rewardAprPct = stamp(src.basis.reward);
    report.filled.rewardAprPct++;
  }
  // The fee per trade is only filled when the row has none, so a value already on the row is kept.
  if (fill.poolFeePct !== null && row.poolFeePct === null) {
    row.poolFeePct = fill.poolFeePct;
    prov.poolFeePct = stamp(src.basis.rate);
    report.filled.poolFeePct++;
  }
  provenance.set(row, prov);
}

/**
 * Sets kind and fills fee24hUsd, fee7dUsd, rewardAprPct and (when empty) poolFeePct on Orca and Raydium rows, in place.
 * Call it before any price model comparison is requested, so the model only sees confirmed full range rows.
 * At most 4 batch calls per exchange, each with an 8 second time limit, cached for 5 minutes and
 * shared by callers that arrive while a fetch runs. A row is changed only when the exchange returned
 * its exact address with the same two mints. A failed call leaves its rows as they were.
 */
export async function enrichLpFees(pools: LpPool[], opts: { get?: FeeGetter; now?: number } = {}): Promise<void> {
  const get = opts.get ?? defaultGet;
  const orca = pickAddresses(pools, isOrcaRow);
  const raydium = pickAddresses(pools, (p) => isRaydiumRow(p) && !isOrcaRow(p));
  const report: LpFeeReport = {
    at: new Date(opts.now ?? Date.now()).toISOString(),
    asked: { orca: orca.length, raydium: raydium.length },
    returned: { orca: 0, raydium: 0 },
    filled: { kind: 0, fee24hUsd: 0, fee7dUsd: 0, rewardAprPct: 0, poolFeePct: 0 },
    rejected: [],
    leftOut: [],
    errors: [],
  };
  if (orca.length + raydium.length === 0) {
    lastReport = report;
    return;
  }
  const key = `lp:fees:${orca.join(',')}|${raydium.join(',')}`;
  const fetched = opts.get
    ? await fetchAll(orca, raydium, get)
    : await cached(key, FEE_TTL_MS, () => fetchAll(orca, raydium, get));
  report.errors.push(...fetched.errors);
  const now = opts.now ?? Date.now();
  const orcaBy = new Map(fetched.orca);
  const rayBy = new Map(fetched.raydium);
  report.returned = { orca: orcaBy.size, raydium: rayBy.size };

  for (const row of pools) {
    if (isOrcaRow(row)) {
      const x = orcaBy.get(row.address);
      if (!x) continue;
      const fill = readOrcaPool(x, row, now);
      if (typeof fill === 'string') report.rejected.push(`${row.address}: ${fill}`);
      else apply(row, fill, { source: 'Orca public API', sourceUrl: `${ORCA_POOLS_URL}/${row.address}`, basis: ORCA_BASIS }, report);
    } else if (isRaydiumRow(row)) {
      const x = rayBy.get(row.address);
      if (!x) continue;
      const fill = readRaydiumPool(x, row, fetched.at);
      if (typeof fill === 'string') report.rejected.push(`${row.address}: ${fill}`);
      else {
        apply(row, fill, { source: 'Raydium public API', sourceUrl: `${RAYDIUM_IDS_URL}?ids=${row.address}`, basis: RAYDIUM_BASIS }, report);
        const move = raydiumMove(x, row);
        if (typeof move === 'string') delete row.move;
        else row.move = move;
      }
    }
  }
  lastReport = report;
}
