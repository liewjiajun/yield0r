// The pool list: a coin GeckoTerminal does not list is a finished search, failed searches get a second
// try, and a partial answer never replaces a fuller one in the cache.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fixture from './fixtures/gt-token-pools-sol.json';
import { clearCache, prime, setBackgroundFetch } from '../src/lib/server/cache';
import { HttpError } from '../src/lib/server/http';
import { fuller, LP_DIRECTORY_KEY, refreshLpDirectory, searchAllCoins, type LpDirectory } from '../src/lib/server/lp-pools';

const SOL = 'So11111111111111111111111111111111111111112';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const UNLISTED = 'DYNoyS3x5qgbccZg7RPXagm4xQzfnm5iwd9o8pMyJtdE';
const dir = (incomplete: number, at: string, pools = 70): LpDirectory => ({
  response: { at, pools: Array.from({ length: pools }, () => ({}) as never), warnings: incomplete ? [`${incomplete} coin searches were incomplete. Other pools can be missing.`] : [] },
  incomplete, searches: 34,
});
const short = { data: fixture.data.slice(0, 5) };      // under 20 rows: the last page

describe('the pool list cache keeps the fuller answer', () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in unit tests'));
  beforeAll(() => { clearCache(); setBackgroundFetch(false); process.env.YIELD0R_CACHE_DIR = '/nonexistent-yield0r-test-cache'; });
  afterAll(() => { setBackgroundFetch(true); expect(fetchSpy).not.toHaveBeenCalled(); fetchSpy.mockRestore(); });

  it('a refresh with more incomplete searches keeps the stored answer', () => {
    const stored = dir(0, '2026-12-10T12:00:00.000Z'), fresh = dir(7, '2026-12-10T12:40:00.000Z', 60);
    expect(fuller(stored, fresh)).toBe(stored);
  });

  it('a refresh as complete or more complete replaces it', () => {
    const stored = dir(1, '2026-12-10T12:00:00.000Z');
    expect(fuller(stored, dir(1, '2026-12-10T12:40:00.000Z'))).not.toBe(stored);
    expect(fuller(stored, dir(0, '2026-12-10T12:40:00.000Z'))).not.toBe(stored);
    expect(fuller(undefined, dir(7, '2026-12-10T12:40:00.000Z')).incomplete).toBe(7);
  });

  it('a stored answer over a different list of coins does not hold back a new one', () => {
    const stored = { ...dir(0, '2026-12-10T12:00:00.000Z'), searches: 33 };
    expect(fuller(stored, dir(2, '2026-12-10T12:40:00.000Z')).incomplete).toBe(2);
  });

  it('refreshLpDirectory keeps the cached fuller answer, with its own time', async () => {
    const stored = dir(0, '2026-12-10T12:00:00.000Z');
    prime(LP_DIRECTORY_KEY, stored, 1);
    const kept = await refreshLpDirectory(async () => dir(7, '2026-12-10T12:40:00.000Z', 60));
    expect(kept).toBe(stored);
    expect(kept.response.at).toBe('2026-12-10T12:00:00.000Z');
    expect(kept.response.pools).toHaveLength(70);
    const better = await refreshLpDirectory(async () => dir(0, '2026-12-10T12:50:00.000Z', 71));
    expect(better.response.pools).toHaveLength(71);
  });
});

describe('searchAllCoins', () => {
  it('a coin GeckoTerminal does not list (404) is a finished search with no pools', async () => {
    const get = vi.fn(async (path: string) => {
      if (path.includes(UNLISTED)) throw new HttpError(404, `https://x/${path}`, '');
      return short;
    });
    const r = await searchAllCoins([SOL, UNLISTED], get, 0);
    expect(r.incomplete).toBe(0);
    expect(r.pools.length).toBeGreaterThan(0);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('a busy answer gets one more try from the page that failed, and counts only if that fails too', async () => {
    let usdcCalls = 0;
    const get = vi.fn(async (path: string) => {
      if (path.includes(USDC)) {
        usdcCalls++;
        if (usdcCalls === 1) throw new HttpError(429, `https://x/${path}`, '');
      }
      if (path.includes('always-busy')) throw new HttpError(429, `https://x/${path}`, '');
      return short;
    });
    const r = await searchAllCoins([SOL, USDC, 'always-busy'], get, 0);
    expect(usdcCalls).toBe(2);
    expect(r.incomplete).toBe(1);
    expect(get.mock.calls.filter(([p]) => String(p).includes('always-busy'))).toHaveLength(2);
  });

  it('every search failing twice is an error, never an empty list', async () => {
    const get = async (path: string): Promise<{ data: unknown[] }> => { throw new HttpError(429, `https://x/${path}`, ''); };
    await expect(searchAllCoins([SOL, USDC], get, 0)).rejects.toThrow('Pool discovery did not return usable data.');
  });
});
