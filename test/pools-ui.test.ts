// What is left of the pools page: pool rows live in All rates, and /pools sends visitors home. These are
// the helpers those rows still use. Pool addresses start with "sample" so none can be taken for a real pool.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LpPool } from '../src/lib/lp-types';
import { hostOf, safeUrl } from '../src/components/pools/credits';
import { feeWindowLine, readResponse } from '../src/components/pools/view';

const AT = '2026-12-04T06:00:00.000Z';
const SOL = { mint: 'So11111111111111111111111111111111111111112', symbol: 'SOL' };
const JITO = { mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', symbol: 'JitoSOL' };
const USDC = { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC' };
const USDT = { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT' };

function pool(over: Partial<LpPool>): LpPool {
  return {
    address: 'sample-pool', dex: 'Orca', tokenA: JITO, tokenB: SOL, kind: 'concentrated',
    tvlUsd: null, volume24hUsd: null, fee24hUsd: null, rewardAprPct: null, poolFeePct: null,
    source: 'GeckoTerminal', sourceUrl: 'https://www.geckoterminal.com/solana/pools/sample-pool', at: AT, comparison: null, ...over,
  };
}

const FULL = pool({ address: 'sample-full', dex: 'Raydium', tokenA: SOL, tokenB: USDC, kind: 'full', tvlUsd: 12_340_000 });
const CONC = pool({ address: 'sample-conc', tvlUsd: 5_000_000 });
const OTHER = pool({ address: 'sample-other', dex: 'Meteora', tokenA: USDC, tokenB: USDT, kind: 'other', tvlUsd: 40_000_000 });

describe('pool helpers that All rates still uses', () => {
  it('names the window in Details, and adds the 7 day figure only under a 24 hour headline', () => {
    expect(feeWindowLine({ fee24hUsd: 500, fee7dUsd: 700, tvlUsd: 36_500 })).toBe(
      'Fee yield from the last 24 hours of fees over pool size, as a yearly rate. Over the last 7 days it was 100.00%.',
    );
    expect(feeWindowLine({ fee24hUsd: 500, fee7dUsd: null, tvlUsd: 36_500 })).toBe('Fee yield from the last 24 hours of fees over pool size, as a yearly rate.');
    expect(feeWindowLine({ fee24hUsd: null, fee7dUsd: 700, tvlUsd: 36_500 })).toBe('Fee yield from the last 7 days of fees over pool size, as a yearly rate.');
    expect(feeWindowLine({ fee24hUsd: null, fee7dUsd: null, tvlUsd: 36_500 })).toBe('Fee yield: not reported, because the source gave no fee figure or no pool size.');
    expect(feeWindowLine({ fee24hUsd: 5, fee7dUsd: 0, tvlUsd: 1000 })).toContain('Over the last 7 days it was 0.00%.');
  });

  it('rejects a response it cannot read and leaves out incomplete rows with a note', () => {
    expect(readResponse(null).ok).toBe(false);
    expect(readResponse({ at: AT, pools: 'x', warnings: [] }).ok).toBe(false);
    const r = readResponse({ at: AT, pools: [FULL, { ...CONC, tokenB: { mint: '', symbol: 'SOL' } }, { ...OTHER, kind: 'stable' }, { ...CONC, at: 'later' }], warnings: ['A source was slow.'] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.pools.map((p) => p.address)).toEqual(['sample-full']);
    expect(r.data.warnings).toEqual(['A source was slow.', '3 pools were left out because the data for them was incomplete.']);
  });

  it('links only https addresses and names their host', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('http://example.com')).toBeNull();
    expect(safeUrl('https://www.geckoterminal.com/solana/pools/x')).toBe('https://www.geckoterminal.com/solana/pools/x');
    expect(hostOf('https://www.geckoterminal.com/solana/pools/x')).toBe('geckoterminal.com');
  });
});

describe('the pools page is gone', () => {
  it('/pools redirects to the home page', () => {
    const page = readFileSync(new URL('../src/app/pools/page.tsx', import.meta.url), 'utf8');
    expect(page).toContain('import { redirect } from "next/navigation";');
    expect(page).toContain('redirect("/");');
    expect(readdirSync(new URL('../src/app/pools/', import.meta.url))).toEqual(['page.tsx']);
  });

  it('leaves no link to /pools and none of the page components', () => {
    for (const f of ['PoolsPage.tsx', 'PoolsWindow.tsx', 'PoolsLink.tsx', 'PoolRow.tsx', 'PoolDetails.tsx', 'PoolFilters.tsx', 'PoolHistory.tsx', 'pools.css']) {
      expect(existsSync(new URL(`../src/components/pools/${f}`, import.meta.url)), f).toBe(false);
    }
    const app = readFileSync(new URL('../src/components/app/App.tsx', import.meta.url), 'utf8');
    expect(app).not.toMatch(/PoolsLink|href="\/pools"/);
  });

  it('still reads /api/lps once, with no timer', () => {
    const hook = readFileSync(new URL('../src/components/pools/usePools.ts', import.meta.url), 'utf8');
    expect(hook).not.toMatch(/setInterval|setTimeout|client\/mock/);
    expect(hook.match(/getJson/g)?.length).toBe(2);
    expect(hook).toContain('"/api/lps"');
  });
});
