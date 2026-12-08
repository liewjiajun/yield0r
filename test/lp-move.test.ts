// Which pools yield0r can move money into (LpPool.move), and pool shares read from Raydium's lps answer.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LpPool } from '../src/lib/lp-types';
import { enrichLpFees, RAYDIUM_AMM_V4, RAYDIUM_CLMM, RAYDIUM_CPMM, raydiumMove, type FeeGetter, type RaydiumPool } from '../src/lib/server/lp-fees';
import { cutDecimal, fetchLpPools, LP_FAILED_WARNING, lpCandidates, lpShareHolding, poolFeeAprPct, priceLpHolding, readLpShares } from '../src/lib/server/lp-holdings';
import { lpFeeYield } from '../src/components/rates/view';
import type { PriceUsd } from '../src/lib/server/prices';
import { suggestAll } from '../src/lib/server/suggest';
import type { Venue } from '../src/lib/types';

const info = JSON.parse(readFileSync(new URL('./fixtures/raydium-pool-info.json', import.meta.url), 'utf8')) as { data: RaydiumPool[] };
const wallet = JSON.parse(readFileSync(new URL('./fixtures/lp-wallet-share.json', import.meta.url), 'utf8')) as {
  accounts: { mint: string; amount: string }[]; asked: string[]; raydium: { success: boolean; data: (RaydiumPool | null)[] };
};
const pool = (i: number, over: Partial<RaydiumPool> = {}): RaydiumPool => ({ ...structuredClone(info.data[i]), ...over });
const rowOf = (x: RaydiumPool, dex = 'Raydium'): LpPool => ({
  address: x.id!, dex, kind: 'other', tokenA: { mint: x.mintA!.address!, symbol: 'A' }, tokenB: { mint: x.mintB!.address!, symbol: 'B' },
  tvlUsd: 1, volume24hUsd: 1, fee24hUsd: null, rewardAprPct: null, poolFeePct: null,
  source: 'GeckoTerminal', sourceUrl: 'https://www.geckoterminal.com', at: '2026-12-08T00:00:00Z', comparison: null,
});

describe('raydiumMove: the pool admission rule', () => {
  it('admits every Raydium standard pool on AMM v4 in the fixture, with its LP coin', () => {
    expect(info.data.length).toBe(3);
    for (const x of info.data) {
      expect(x.programId).toBe(RAYDIUM_AMM_V4);
      expect(raydiumMove(x, rowOf(x))).toEqual({ lpMint: x.lpMint!.address, lpDecimals: x.lpMint!.decimals });
    }
  });

  it('turns away a CPMM pool, a concentrated pool, a stable pool and a pool with no LP coin', () => {
    expect(raydiumMove(pool(0, { programId: RAYDIUM_CPMM }))).toMatch(/AMM v4/);
    expect(raydiumMove(pool(0, { type: 'Concentrated', programId: RAYDIUM_CLMM }))).toMatch(/not Standard/);
    expect(raydiumMove(pool(0, { pooltype: ['Amm', 'StablePool'] }))).toMatch(/stable/);
    expect(raydiumMove(pool(0, { pooltype: undefined }))).toMatch(/pooltype/);
    expect(raydiumMove(pool(0, { lpMint: undefined }))).toMatch(/LP coin address/);
    expect(raydiumMove(pool(0, { lpMint: { address: info.data[0].lpMint!.address } }))).toMatch(/decimals/);
  });

  it('turns away a pool whose address or coins differ from the row, or with a coin not in the registry', () => {
    const x = pool(0);
    expect(raydiumMove(x, { ...rowOf(x), address: info.data[1].id! })).toMatch(/address/);
    expect(raydiumMove(x, { ...rowOf(x), tokenB: { mint: info.data[2].mintB!.address!, symbol: 'B' } })).toMatch(/mints/);
    expect(raydiumMove(pool(0, { mintB: { address: info.data[0].lpMint!.address } }))).toMatch(/registry/);
  });
});

describe('move on pool rows', () => {
  it('is set on Raydium standard rows only, and kept off CPMM, stable and failed rows', async () => {
    const answers = [pool(0), pool(1, { programId: RAYDIUM_CPMM }), pool(2, { pooltype: ['StablePool'] })];
    const get: FeeGetter = async () => ({ success: true, data: answers });
    const rows = answers.map((x) => rowOf(x));
    await enrichLpFees(rows, { get });
    expect(rows[0].move).toEqual({ lpMint: info.data[0].lpMint!.address, lpDecimals: info.data[0].lpMint!.decimals });
    expect(rows[0].kind).toBe('full');
    expect('move' in rows[1]).toBe(false);
    expect(rows[1].kind).toBe('full');            // still a full range design, but compare only
    expect('move' in rows[2]).toBe(false);
    const down = [rowOf(pool(0))];
    await enrichLpFees(down, { get: async () => { throw new Error('down'); } });
    expect('move' in down[0]).toBe(false);
  });
});

const balances = new Map(wallet.accounts.map((a) => [a.mint, BigInt(a.amount)] as [string, bigint]));
const lpMint = wallet.raydium.data[0]!.lpMint!.address!;
const fixtureGet = (seen: string[] = []) => async (url: string) => { seen.push(url); return wallet.raydium; };

describe('pool shares in a wallet', () => {
  it('asks for untracked coins only, largest balance first', () => {
    expect(lpCandidates(balances)).toEqual(wallet.asked);
    const many = new Map(Array.from({ length: 25 }, (_, i) => [`m${String(i).padStart(2, '0')}`, BigInt(i + 1)] as [string, bigint]));
    expect(lpCandidates(many)).toHaveLength(20);
    expect(lpCandidates(many)[0]).toBe('m24');
  });

  it('reads the share as two coins in proportion to the pool', async () => {
    const seen: string[] = [];
    const r = await readLpShares(balances, { get: fixtureGet(seen) });
    expect(seen).toHaveLength(1);
    expect(r.warning).toBeNull();
    expect([...r.mints]).toEqual([lpMint]);
    const h = r.holdings[0], x = wallet.raydium.data[0]!;
    expect(h.id).toBe(`raydium-lp:${x.id}`);
    expect(h).toMatchObject({ protocol: 'raydium-lp', venueId: null, amountRaw: balances.get(lpMint)!.toString(), currentApy: 0, rateUnknown: true, earningPerYearUsd: null });
    expect(h.token).toMatchObject({ mint: lpMint, symbol: 'SOL/USDC LP', name: 'Raydium SOL/USDC pool share', decimals: x.lpMint!.decimals, family: 'OTHER', coingeckoId: null });
    const share = Number(h.amount) / Number(x.lpAmount);
    expect(Number(h.lp!.a.amount)).toBeCloseTo(share * Number(x.mintAmountA), 6);
    expect(Number(h.lp!.b.amount)).toBeCloseTo(share * Number(x.mintAmountB), 4);
    expect(h.lp!.b.amount.split('.')[1]?.length ?? 0).toBeLessThanOrEqual(6);
    // The last 24 hours, as Raydium shows it: its own day.apr equals day.volumeFee x 365 / tvl to two decimals.
    const day = x.day as { volumeFee: number; apr: number };
    const want = lpFeeYield({ fee7dUsd: x.week!.volumeFee!, fee24hUsd: day.volumeFee, tvlUsd: Number(x.tvl) })!;
    expect(want.window).toBe('24h');
    expect(h.lp!.feeAprPct).toBeCloseTo(want.pct, 9);
    expect(h.lp!.feeAprPct).toBeCloseTo(day.apr, 2);
  });

  it('values the share from both coins, within 2% of Raydium lpPrice', async () => {
    const h = (await readLpShares(balances, { get: fixtureGet() })).holdings[0], x = wallet.raydium.data[0]!;
    // Prices consistent with the pool itself: SOL at the pool's own price in USDC, USDC at that price's unit.
    const unit = Number(x.tvl) / (Number(x.mintAmountA) * Number((x as { price?: number }).price) + Number(x.mintAmountB));
    const p = (usd: number): PriceUsd => ({ usd, source: 'CoinGecko', at: '' });
    const priced = priceLpHolding(h, { [h.lp!.a.mint]: p(Number((x as { price?: number }).price) * unit), [h.lp!.b.mint]: p(unit) });
    const lpUsd = Number(h.amount) * Number(x.lpPrice);
    expect(Math.abs(priced.usd! / lpUsd - 1)).toBeLessThan(0.02);
    expect(priced.priceUsd).toBeCloseTo(priced.usd! / Number(h.amount), 9);
    expect(priced.priceSource).toBe('CoinGecko');
  });

  it('gets no automatic suggestion, even beside a venue for the very same coin', async () => {
    const h = priceLpHolding((await readLpShares(balances, { get: fixtureGet() })).holdings[0], {});
    const v = { id: 'x', protocol: 'jupiter-lend', family: 'OTHER', deposit: h.token, receipt: null, actionable: true, risk: [],
      rate: { apy: 99 } } as unknown as Venue;
    expect(suggestAll([h], [v])).toEqual([]);
  });

  it('keeps the value unknown when a price is missing', async () => {
    const h = (await readLpShares(balances, { get: fixtureGet() })).holdings[0];
    const priced = priceLpHolding(h, { [h.lp!.a.mint]: { usd: 2, source: 'CoinGecko', at: '' } });
    expect(priced.usd).toBeNull();
    expect(priced.priceUsd).toBeNull();
  });

  it('shows no share and one warning when Raydium fails, answers badly or runs out of time', async () => {
    for (const get of [
      async () => { throw new Error('HTTP 500'); },
      async () => ({ success: false, data: [] }),
      async () => ({ success: true, data: [null] }),
      () => new Promise<unknown>(() => undefined),
    ]) {
      const r = await readLpShares(balances, { get, budgetMs: 50 });
      expect(r.holdings).toEqual([]);
      expect(r.warning).toBe(LP_FAILED_WARNING);
    }
  });

  it('makes no call for a wallet with only tracked coins, and drops a pool that fails admission', async () => {
    const seen: string[] = [];
    const tracked = new Map([[wallet.raydium.data[0]!.mintB!.address!, BigInt(5)]]);
    expect(await readLpShares(tracked, { get: fixtureGet(seen) })).toEqual({ holdings: [], mints: new Set(), warning: null });
    expect(seen).toHaveLength(0);
    const cpmm = { ...wallet.raydium, data: [{ ...wallet.raydium.data[0]!, programId: RAYDIUM_CPMM }, null, null] };
    expect((await readLpShares(balances, { get: async () => cpmm })).holdings).toEqual([]);
    expect(await fetchLpPools(['x'], async () => ({ success: true, data: [wallet.raydium.data[0]] }))).toMatchObject({ pools: new Map() });
  });

  it('cuts amounts rather than rounding up, and has no fee yield without checked fees', () => {
    expect(cutDecimal(1.23456789, 6)).toBe('1.234567');
    expect(cutDecimal(2, 6)).toBe('2');
    expect(poolFeeAprPct({ ...wallet.raydium.data[0]!, week: undefined, day: undefined })).toBeNull();
    expect(lpShareHolding(lpMint, BigInt(1), { ...wallet.raydium.data[0]!, lpAmount: undefined })).toBeNull();
  });
});
