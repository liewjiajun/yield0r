// Staking coins added from CoinGecko's "Liquid Staked SOL" category: registry shape, the movable
// rule, and one row per coin when DefiLlama lists the same coin.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import registry from '../src/lib/registry.json';
import { clearCache, prime, setBackgroundFetch } from '../src/lib/server/cache';
import { llamaStaking, parseLlama, watchRows } from '../src/lib/server/llama';
import { regToken, WSOL, type RegToken } from '../src/lib/server/prices';
import { categoryOnly, CG_CATEGORY_SEEN, stakingActionable, THIN_EXIT_USD } from '../src/lib/server/risk';
import { STAKING_COINS, stakingVenue } from '../src/lib/server/venues';

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const tokens = registry.tokens as RegToken[];
const added = tokens.filter((t) => t.seenIn.includes(CG_CATEGORY_SEEN));
const markets = fx('cg-markets-liquid-staked-sol.json') as { id: string; symbol: string; market_cap: number | null }[];

describe('registry: coins from the CoinGecko category', () => {
  it('keeps the first 25 entries exactly as committed before the category was added', () => {
    // sha256 of JSON.stringify(tokens) from `git show HEAD:src/lib/registry.json` before this change.
    const hash = createHash('sha256').update(JSON.stringify(tokens.slice(0, 25))).digest('hex');
    expect(hash).toBe('4add3090b5df2df5cb0115cd820e1369be8974915e7a28e03277b9de3a963d34');
  });

  it('appends only category coins, after the first 25, in the registry shape', () => {
    expect(added.length).toBeGreaterThan(0);
    expect(tokens.slice(0, 25).some((t) => t.seenIn.includes(CG_CATEGORY_SEEN))).toBe(false);
    for (const t of added) {
      expect(Object.keys(t)).toEqual(['mint', 'symbol', 'name', 'decimals', 'seenIn', 'coingeckoId', 'family', 'isLst']);
      expect(t.seenIn).toEqual([CG_CATEGORY_SEEN]);
      expect(t).toMatchObject({ family: 'SOL', isLst: true });
      expect(Number.isInteger(t.decimals)).toBe(true);
      expect(t.symbol).not.toBe(t.symbol.toLowerCase());     // on-chain casing, not CoinGecko's lower case
    }
  });

  it('has no mint and no CoinGecko id twice', () => {
    const mints = tokens.map((t) => t.mint), ids = tokens.map((t) => t.coingeckoId).filter(Boolean);
    expect(new Set(mints).size).toBe(mints.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every added coin is in the category sample with a market cap of at least $5M', () => {
    for (const t of added) {
      const m = markets.find((c) => c.id === t.coingeckoId);
      expect(m, t.symbol).toBeDefined();
      expect(m!.market_cap!).toBeGreaterThanOrEqual(5_000_000);
      expect(m!.symbol).toBe(t.symbol.toLowerCase());
    }
  });

  it('every added coin is measured as a staking coin', () => {
    for (const t of added) expect(STAKING_COINS.map((s) => s.mint)).toContain(t.mint);
  });
});

describe('movable only with $1M of counted pool depth', () => {
  const cat = added[0];
  const old = regToken('J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn')!;

  it('a category coin needs a known depth of at least $1M', () => {
    expect(categoryOnly(cat)).toBe(true);
    expect(stakingActionable(cat, undefined)).toBe(false);
    expect(stakingActionable(cat, null)).toBe(false);
    expect(stakingActionable(cat, Number.NaN)).toBe(false);
    expect(stakingActionable(cat, THIN_EXIT_USD - 0.01)).toBe(false);
    expect(stakingActionable(cat, THIN_EXIT_USD)).toBe(true);
    expect(stakingActionable(cat, 31_700_000)).toBe(true);
  });

  it('a coin the registry had before stays movable whatever its depth', () => {
    expect(categoryOnly(old)).toBe(false);
    expect(stakingActionable(old, undefined)).toBe(true);
    expect(stakingActionable(old, 0)).toBe(true);
    expect(categoryOnly({ ...cat, seenIn: [CG_CATEGORY_SEEN, 'lst'] })).toBe(false);
  });
});

describe('a measured row replaces the DefiLlama compare only row', () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in unit tests'));
  beforeAll(() => {
    clearCache();
    setBackgroundFetch(false);
    process.env.YIELD0R_CACHE_DIR = '/nonexistent-yield0r-test-cache';
  });
  afterAll(() => {
    setBackgroundFetch(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
  const { rows } = parseLlama(fx('llama-cg-lsts.json'), '2026-12-08T00:00:00.000Z');
  const bySym = (s: string) => added.find((t) => t.symbol.toUpperCase() === s)!;

  for (const sym of ['PSOL', 'BBSOL']) {
    it(`${sym}: llamaStaking finds DefiLlama's staking row, and the board drops it from compare only`, () => {
      const t = bySym(sym);
      expect(t).toBeDefined();
      const l = llamaStaking(rows, t.symbol, WSOL);
      expect(l).toBeDefined();
      expect(l!.underlyingTokens).toEqual([WSOL]);
      const listed = new Set([l!.pool]);
      expect(watchRows(rows, (m) => m === WSOL, listed).map((r) => r.pool)).not.toContain(l!.pool);
      expect(watchRows(rows, (m) => m === WSOL, new Set()).map((r) => r.pool)).toContain(l!.pool);
    });
  }

  it('a category coin with thin pools is listed, not measured yet, and compare only', () => {
    const t = bySym('PSOL');
    prime(`gt:pools:${t.mint}`, [], 1e9);
    const v = stakingVenue(t, llamaStaking(rows, t.symbol, WSOL), null, null);
    expect(v.id).toBe(`lst:${t.mint}`);
    expect(v.rateUnknown).toBe(true);
    expect(v.actionable).toBe(false);
    // With DefiLlama's 30 day average shown instead, the $1M depth rule still keeps it compare only.
    const shown = stakingVenue(t, llamaStaking(rows, t.symbol, WSOL), null, '2026-12-08T00:00:00.000Z');
    expect(shown.rateUnknown).toBeUndefined();
    expect(shown.rate.source).toBe('DefiLlama, 30 day average');
    expect(shown.actionable).toBe(false);
  });
});
