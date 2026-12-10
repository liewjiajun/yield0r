import { describe, expect, it } from 'vitest';
import type { LpPool } from '../src/lib/lp-types';
import { enrichDlmm } from '../src/lib/server/lp-meteora';
import { HttpError } from '../src/lib/server/http';

const SOL = 'So11111111111111111111111111111111111111112';
const JITO = 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn';
// Pool addresses as /api/lps listed them on 10 Dec 2026.
const LISTED = 'DZ2vZJMLKt1cExzyFeyoGV3panTJufRFMiLXJKSa2mPP';
const MISSED = 'BoeMUkCLHchTD31HdXsbDExuZZfcUppSLpYtV3LZTH6U';
const DAMM = 'ERgpKaq59Nnfm9YRVAAhnq16cZhHxGcDoDWCzXbhiaNw';
const FAILS = 'HcjZvfeSNJbNkfLD4eEcRBr96AD3w1GpmMppaeRZf7ur';

const pool = (address: string, dex = 'Meteora'): LpPool => ({
  address, dex, tokenA: { mint: JITO, symbol: 'JitoSOL' }, tokenB: { mint: SOL, symbol: 'SOL' }, kind: 'other',
  tvlUsd: 1, volume24hUsd: 1, fee24hUsd: null, rewardAprPct: null, poolFeePct: null,
  source: 'GeckoTerminal', sourceUrl: `https://www.geckoterminal.com/solana/pools/${address}`, at: '2026-12-10T15:00:00Z', comparison: null,
});
// Trimmed from Meteora's live answer for BoeMUk on 10 Dec 2026 (bin step 1, 9.37 USD fees in 24 hours).
const dlmm = (address: string, fees = 9.373441553685783) => ({
  address, token_x: { address: JITO }, token_y: { address: SOL }, fees: { '24h': fees },
  has_farm: false, farm_apr: 0, pool_config: { bin_step: 1 }, is_blacklisted: false,
});

describe('enrichDlmm', () => {
  it('looks up each Meteora pool the first page missed, by its own address', async () => {
    const asked: string[] = [];
    const ps = [pool(LISTED), pool(MISSED), pool(DAMM), pool(FAILS), pool(MISSED.replace('B', 'C'), 'Orca')];
    await enrichDlmm(ps, async (url) => {
      asked.push(url);
      if (url.endsWith('?page_size=100')) return { data: [dlmm(LISTED, 1)] };
      if (url.endsWith(MISSED)) return dlmm(MISSED);
      if (url.endsWith(DAMM)) throw new HttpError(404, url, 'Not Found');
      throw new Error('timed out');
    });
    expect(ps.map((p) => p.kind)).toEqual(['concentrated', 'concentrated', 'other', 'other', 'other']);
    expect(ps[1].fee24hUsd).toBeCloseTo(9.3734, 4);
    expect(ps[2].fee24hUsd).toBeNull();
    expect(asked.filter((u) => !u.endsWith('?page_size=100')).map((u) => u.split('/').pop()).sort()).toEqual([DAMM, FAILS, MISSED].sort());
  });

  it('still looks pools up one by one when the list itself fails', async () => {
    const ps = [pool(MISSED)];
    await enrichDlmm(ps, async (url) => {
      if (url.endsWith('?page_size=100')) throw new Error('down');
      return dlmm(MISSED);
    });
    expect(ps[0].kind).toBe('concentrated');
  });

  it('keeps a pool as other when Meteora names different coins for that address', async () => {
    const ps = [pool(MISSED)];
    await enrichDlmm(ps, async (url) => (url.endsWith('?page_size=100') ? { data: [] } : { ...dlmm(MISSED), token_y: { address: JITO } }));
    expect(ps[0].kind).toBe('other');
  });

  it('asks for nothing when there is no Meteora pool', async () => {
    let calls = 0;
    await enrichDlmm([pool(MISSED, 'Orca')], async () => { calls++; return {}; });
    expect(calls).toBe(0);
  });
});
