import { describe, expect, it } from 'vitest';
import type { LpPool } from '../src/lib/lp-types';
import {
  enrichLpFees, FEE_BATCH, lastLpFeeReport, lpFeeProvenance, RAYDIUM_AMM_V4, RAYDIUM_CLMM, RAYDIUM_CPMM, raydiumKind,
  readOrcaPool, readRaydiumPool, type FeeGetter,
} from '../src/lib/server/lp-fees';

const SOL = 'So11111111111111111111111111111111111111112';
const JITO = 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const NOW = Date.parse('2026-12-04T12:00:00Z');
const ORCA_ADDR = 'Hp53XEtt4S8SvPCXarsLSdGfZBuUr5mMmZmX2DRNXQKp';
const RAY_ADDR = '2uoKbPEidR7KAMYtY4x7xdkHXWqYib5k4CutJauSL3Mc';

const row = (address: string, dex: string, a = JITO, b = SOL): LpPool => ({
  address, dex, tokenA: { mint: a, symbol: 'A' }, tokenB: { mint: b, symbol: 'B' }, kind: 'concentrated',
  tvlUsd: 1, volume24hUsd: 1, fee24hUsd: null, rewardAprPct: null, poolFeePct: null,
  source: 'GeckoTerminal', sourceUrl: 'https://www.geckoterminal.com', at: '2026-12-04T11:59:00Z', comparison: null,
});

// Trimmed from the live Orca answer for this pool on 4 Dec 2026 (fixed 0.01% fee: fees = volume x rate).
const orcaPool = (over: Record<string, unknown> = {}) => ({
  address: ORCA_ADDR, poolType: 'whirlpool', tokenMintA: SOL, tokenMintB: JITO, feeRate: 100, adaptiveFeeEnabled: false,
  adaptiveFee: null, tvlUsdc: '3692910.35', updatedAt: '2026-12-04T11:07:18.647606Z',
  stats: { '24h': { volume: '4367105.93', fees: '436.374070353', rewards: '0' } },
  rewards: [{ active: false, emissionsPerSecond: '0' }],
  ...over,
});

// Trimmed from the live Raydium answer for this pool on 4 Dec 2026 (0.01% fee).
const rayPool = (over: Record<string, unknown> = {}) => ({
  id: RAY_ADDR, type: 'Concentrated', programId: RAYDIUM_CLMM, mintA: { address: SOL }, mintB: { address: JITO }, feeRate: 0.0001,
  hasDynamicFee: false, farmOngoingCount: 0,
  day: { volume: 1529441.3889876632, volumeFee: 152.94430629565565, rewardApr: [0] },
  ...over,
});

describe('Orca reader', () => {
  it('takes gross 24 hour fees, the fixed rate and zero incentives', () => {
    const f = readOrcaPool(orcaPool(), row(ORCA_ADDR, 'orca'), NOW);
    if (typeof f === 'string') throw new Error(f);
    expect(f.kind).toBe('concentrated');
    expect(f.fee24hUsd).toBeCloseTo(436.374, 3);
    expect(f.poolFeePct).toBe(0.01);
    expect(f.rewardAprPct).toBe(0);
    expect(f.at).toBe('2026-12-04T11:07:18.647Z');
  });

  it('refuses a different address, other mints, a non whirlpool and stale figures', () => {
    const r = row(ORCA_ADDR, 'orca');
    expect(readOrcaPool(orcaPool({ address: RAY_ADDR }), r, NOW)).toMatch(/address/);
    expect(readOrcaPool(orcaPool({ tokenMintB: USDC }), r, NOW)).toMatch(/mints/);
    expect(readOrcaPool(orcaPool({ poolType: 'splash' }), r, NOW)).toMatch(/whirlpool/);
  });

  it('keeps the design but uses no figures when they are stale or undated', () => {
    const r = row(ORCA_ADDR, 'orca');
    for (const updatedAt of ['2026-12-03T00:00:00Z', undefined]) {
      const f = readOrcaPool(orcaPool({ updatedAt }), r, NOW);
      if (typeof f === 'string') throw new Error(f);
      expect(f.kind).toBe('concentrated');
      expect([f.fee24hUsd, f.rewardAprPct, f.poolFeePct]).toEqual([null, null, null]);
      expect(f.why.join(' ')).toMatch(/older|updatedAt/);
    }
  });

  it('leaves fees null when they do not fit volume times the rate', () => {
    // A live Orca pool once reported fees of 0.4% of volume against a 1% rate.
    const f = readOrcaPool(orcaPool({ stats: { '24h': { volume: '1000', fees: '0.37', rewards: '0' } } }), row(ORCA_ADDR, 'orca'), NOW);
    if (typeof f === 'string') throw new Error(f);
    expect(f.fee24hUsd).toBeNull();
    expect(f.why.join(' ')).toMatch(/do not fit/);
  });

  it('accepts adaptive fees up to the maximum rate but gives no single fee per trade', () => {
    const p = orcaPool({ adaptiveFeeEnabled: true, adaptiveFee: { maxRate: 6970 }, stats: { '24h': { volume: '1000', fees: '0.15', rewards: null } } });
    const f = readOrcaPool(p, row(ORCA_ADDR, 'orca'), NOW);
    if (typeof f === 'string') throw new Error(f);
    expect(f.fee24hUsd).toBe(0.15);
    expect(f.poolFeePct).toBeNull();
    expect(f.rewardAprPct).toBeNull();
  });

  it('annualises reported reward dollars over Orca TVL', () => {
    const p = orcaPool({ tvlUsdc: '1000000', stats: { '24h': { volume: '0', fees: '0', rewards: '100' } } });
    const f = readOrcaPool(p, row(ORCA_ADDR, 'orca'), NOW);
    if (typeof f === 'string') throw new Error(f);
    expect(f.rewardAprPct).toBeCloseTo(3.65, 9);
    expect(f.fee24hUsd).toBe(0);
  });
});

describe('7 day fees', () => {
  const at = '2026-12-04T12:00:00.000Z';
  it('reads Orca stats 7d fees and Raydium week volumeFee when they fit volume at the fee rate', () => {
    const o = readOrcaPool(orcaPool({ stats: { '24h': { volume: '1000', fees: '0.1', rewards: '0' }, '7d': { volume: '70000', fees: '7' } } }), row(ORCA_ADDR, 'orca'), NOW);
    if (typeof o === 'string') throw new Error(o);
    expect(o.fee7dUsd).toBe(7);
    const r = readRaydiumPool(rayPool({ week: { volume: 50000, volumeFee: 5 } }), row(RAY_ADDR, 'raydium-clmm'), at);
    if (typeof r === 'string') throw new Error(r);
    expect(r.fee7dUsd).toBe(5);
  });

  it('leaves 7 day fees null when missing, negative or not fitting, never zero', () => {
    const r0 = row(ORCA_ADDR, 'orca');
    for (const week of [undefined, { volume: '70000', fees: '-1' }, { volume: '70000', fees: '700' }, { volume: null, fees: '7' }]) {
      const o = readOrcaPool(orcaPool({ stats: { '24h': { volume: '1000', fees: '0.1', rewards: '0' }, '7d': week } }), r0, NOW);
      if (typeof o === 'string') throw new Error(o);
      expect(o.fee7dUsd).toBeNull();
    }
    const r = readRaydiumPool(rayPool(), row(RAY_ADDR, 'raydium-clmm'), at);
    if (typeof r === 'string') throw new Error(r);
    expect(r.fee7dUsd).toBeNull();
    const dyn = readRaydiumPool(rayPool({ hasDynamicFee: true, week: { volume: 50000, volumeFee: 5 } }), row(RAY_ADDR, 'raydium-clmm'), at);
    if (typeof dyn === 'string') throw new Error(dyn);
    expect(dyn.fee7dUsd).toBeNull();
  });
});

describe('Raydium reader', () => {
  const at = '2026-12-04T12:00:00.000Z';

  it('takes gross 24 hour fees, the rate and the reported reward APR', () => {
    const f = readRaydiumPool(rayPool(), row(RAY_ADDR, 'raydium-clmm'), at);
    if (typeof f === 'string') throw new Error(f);
    expect(f.fee24hUsd).toBeCloseTo(152.944, 3);
    expect(f.poolFeePct).toBeCloseTo(0.01, 12);
    expect(f.rewardAprPct).toBe(0);
    expect(f.at).toBe(at);
  });

  it('names the design only from confirmed type and program pairs', () => {
    expect(raydiumKind('Standard', RAYDIUM_AMM_V4)).toBe('full');
    expect(raydiumKind('Standard', RAYDIUM_CPMM)).toBe('full');
    expect(raydiumKind('Concentrated', RAYDIUM_CLMM)).toBe('concentrated');
    expect(raydiumKind('Standard', RAYDIUM_CLMM)).toBe('other');
    expect(raydiumKind('Standard', '5quBtoiQqxF9Jv6KYKctB59NT3gtJD2Y65kdnB1Uev3h')).toBe('other');   // stable AMM
    expect(raydiumKind(undefined, RAYDIUM_CPMM)).toBe('other');
  });

  it('refuses other mints and a dynamic fee figure', () => {
    expect(readRaydiumPool(rayPool({ mintB: { address: USDC } }), row(RAY_ADDR, 'raydium-clmm'), at)).toMatch(/mints/);
    const f = readRaydiumPool(rayPool({ hasDynamicFee: true }), row(RAY_ADDR, 'raydium-clmm'), at);
    if (typeof f === 'string') throw new Error(f);
    expect(f.fee24hUsd).toBeNull();
    expect(f.poolFeePct).toBeNull();
  });

  it('does not trust all zero reward APRs while a farm is running, nor an empty list', () => {
    const r = row(RAY_ADDR, 'raydium-clmm');
    const running = readRaydiumPool(rayPool({ farmOngoingCount: 1 }), r, at);
    const empty = readRaydiumPool(rayPool({ day: { volume: 0, volumeFee: 0, rewardApr: [] } }), r, at);
    if (typeof running === 'string' || typeof empty === 'string') throw new Error('refused');
    expect(running.rewardAprPct).toBeNull();
    expect(empty.rewardAprPct).toBeNull();
    expect(empty.fee24hUsd).toBe(0);
  });

  it('sums several reported incentive APRs', () => {
    const f = readRaydiumPool(rayPool({ farmOngoingCount: 1, day: { volume: 0, volumeFee: 0, rewardApr: [1.5, 2.25] } }), row(RAY_ADDR, 'raydium-clmm'), at);
    if (typeof f === 'string') throw new Error(f);
    expect(f.rewardAprPct).toBe(3.75);
  });
});

describe('enrichLpFees', () => {
  const fake = (calls: string[], fail = false): FeeGetter => async (url) => {
    calls.push(url);
    if (fail) throw new Error('HTTP 503 from api.orca.so/v2/solana/pools');
    if (url.startsWith('https://api.orca.so/')) return { data: [orcaPool()] };
    return { success: true, data: [rayPool(), null] };
  };

  it('fills rows by exact address and mints, with provenance, in one call per exchange', async () => {
    const calls: string[] = [];
    const rows = [row(ORCA_ADDR, 'Orca'), row(RAY_ADDR, 'Raydium CLMM'), row('9d9mb8kooFfaD3SctgZtkxQypkshx6ezhbKio89ixyy2', 'Meteora DLMM')];
    rows[1].poolFeePct = 0.01;
    rows[0].kind = 'full';
    rows[0].comparison = { startAt: 'a', endAt: 'b', priceEffectPct: -1, source: 'test' };
    rows[2].kind = 'other';
    await enrichLpFees(rows, { get: fake(calls), now: NOW });
    expect(calls).toHaveLength(2);
    expect(rows[0].kind).toBe('concentrated');
    expect(rows[0].comparison).toBeNull();
    expect(rows[1].kind).toBe('concentrated');
    expect(rows[2].kind).toBe('other');
    expect(lpFeeProvenance(rows[0])?.kind?.basis).toMatch(/whirlpool/);
    expect(rows[0].fee24hUsd).toBeCloseTo(436.374, 3);
    expect(rows[1].fee24hUsd).toBeCloseTo(152.944, 3);
    expect(rows[2].fee24hUsd).toBeNull();
    expect(rows[2].rewardAprPct).toBeNull();
    expect(lpFeeProvenance(rows[0])?.fee24hUsd?.source).toBe('Orca public API');
    expect(lpFeeProvenance(rows[0])?.fee24hUsd?.basis).toMatch(/Not what one provider earns/);
    expect(lpFeeProvenance(rows[1])?.poolFeePct).toBeUndefined();   // the row's own fee rate is kept
    expect(lastLpFeeReport()?.filled.fee24hUsd).toBe(2);
  });

  it('leaves a row alone when the source pairs a different coin with its address', async () => {
    const rows = [row(ORCA_ADDR, 'orca', JITO, USDC)];
    await enrichLpFees(rows, { get: fake([]), now: NOW });
    expect(rows[0].fee24hUsd).toBeNull();
    expect(rows[0].kind).toBe('concentrated');   // untouched: no match, no change
    expect(lastLpFeeReport()?.rejected[0]).toMatch(/mints/);
  });

  it('marks a confirmed Raydium standard pool full range', async () => {
    const std = rayPool({ type: 'Standard', programId: RAYDIUM_AMM_V4, feeRate: 0.0025, day: { volume: 1000, volumeFee: 2.5, rewardApr: [0, 0] } });
    const get: FeeGetter = async () => ({ success: true, data: [std] });
    const rows = [row(RAY_ADDR, 'raydium')];
    await enrichLpFees(rows, { get, now: NOW });
    expect(rows[0].kind).toBe('full');
    expect(rows[0].fee24hUsd).toBe(2.5);
    expect(rows[0].poolFeePct).toBeCloseTo(0.25, 12);
    expect(rows[0].rewardAprPct).toBe(0);
  });

  it('keeps nulls and names the failure when a source is down', async () => {
    const rows = [row(ORCA_ADDR, 'orca')];
    await enrichLpFees(rows, { get: fake([], true), now: NOW });
    expect(rows[0].fee24hUsd).toBeNull();
    expect(lastLpFeeReport()?.errors[0]).toMatch(/^Orca api\.orca\.so\/v2\/solana\/pools/);
  });

  it('batches addresses and makes no call without Orca or Raydium rows', async () => {
    const calls: string[] = [];
    const many = Array.from({ length: FEE_BATCH + 1 }, (_, i) => row(`${ORCA_ADDR.slice(0, -3)}${String(i).padStart(3, 'A')}`, 'orca'));
    await enrichLpFees(many, { get: fake(calls), now: NOW });
    expect(calls).toHaveLength(2);
    const none: string[] = [];
    await enrichLpFees([row('x', 'meteora')], { get: fake(none), now: NOW });
    expect(none).toHaveLength(0);
  });
});
