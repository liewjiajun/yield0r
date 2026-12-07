import { afterEach, describe, expect, it } from 'vitest';
import {
  HISTORY_DAYS, LpHistoryBusyError, MAX_ACTIVE_FETCHES, MAX_CACHED_POOLS, activeFetches, cachedPools, clearCandleCache,
  fetchPoolCandles, getPoolCandles, historyWindow, isPoolAddress, ohlcvPath, parseCandles, type Getter, type OhlcvBody,
} from '../src/lib/server/lp-candles';

// Orca SOL/USDC pool. Rows below are the first four of a live keyless answer, 4 Dec 2026 11:08 UTC.
const POOL = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';
const SOL = 'So11111111111111111111111111111111111111112';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const NOW = Date.UTC(2026, 11, 4, 11, 8, 49);
const LIVE_ROWS = [
  [1796342400, 68.74258442253976, 69.7892304669436, 66.12034343434338, 66.99639248982119, 68952161.31024241],   // 4 Dec, still trading
  [1796256000, 70.44910976830984, 71.5113939024448, 62.2533948488179, 68.74258442253976, 220380838.98086655],   // 3 Dec
  [1796169600, 72.54221871451593, 73.62364655218329, 70.07786429365959, 70.44910976830984, 70397992.3486794],   // 2 Dec
  [1793750400, 92.67720094366379, 98.05416035472949, 89.74247, 95.59258789216156, 148359590.84397495],          // 4 Nov, first day
  [1793664000, 90, 91, 89, 90.5, 1000],                                                                          // 3 Nov, outside (made up)
];
const meta = (base = SOL, quote = USDC) => ({
  base: { name: base === SOL ? 'Wrapped SOL' : 'USD Coin', symbol: base === SOL ? 'SOL' : 'USDC', address: base },
  quote: { name: quote === SOL ? 'Wrapped SOL' : 'USD Coin', symbol: quote === SOL ? 'SOL' : 'USDC', address: quote },
});
const body = (rows: unknown[], m = meta()): OhlcvBody => ({ data: { attributes: { ohlcv_list: rows } }, meta: m });
const at = (y: number, mo: number, d: number) => Date.UTC(y, mo, d) / 1000;
const flat = (ts: number, p = 2, v = 10) => [ts, p, p, p, p, v];

afterEach(() => clearCandleCache());

describe('pool address check', () => {
  it('accepts 32 byte base58 Solana addresses only', () => {
    expect(isPoolAddress(POOL)).toBe(true);
    expect(isPoolAddress(SOL)).toBe(true);
    for (const bad of ['', 'abc', `${POOL}x`, POOL.replace('C', '0'), 'https://evil.example/x', '../../tokens/x', `${POOL}?a=1`, 11111111111, null]) {
      expect(isPoolAddress(bad)).toBe(false);
    }
    // valid base58 characters, wrong decoded length
    expect(isPoolAddress('1'.repeat(44))).toBe(false);
  });

  it('builds a fixed path with USD prices for the asked mint and refuses anything else', () => {
    expect(ohlcvPath(POOL, SOL)).toBe(`/networks/solana/pools/${POOL}/ohlcv/day?aggregate=1&limit=32&currency=usd&token=${SOL}&include_empty_intervals=false`);
    expect(() => ohlcvPath('x/../y', SOL)).toThrow();
    expect(() => ohlcvPath(POOL, 'base')).toThrow();
  });
});

describe('the 30 day window', () => {
  it('is the 30 finished UTC days before today', () => {
    const w = historyWindow(NOW);
    expect(w).toHaveLength(HISTORY_DAYS);
    expect(w[0]).toBe('2026-11-04');
    expect(w.at(-1)).toBe('2026-12-03');
  });

  it('moves at 00:00 UTC, not local midnight', () => {
    expect(historyWindow(Date.UTC(2026, 11, 4, 23, 59, 59)).at(-1)).toBe('2026-12-03');
    expect(historyWindow(Date.UTC(2026, 11, 5, 0, 0, 0)).at(-1)).toBe('2026-12-04');
  });
});

describe('parsing a live answer', () => {
  const h = parseCandles(body(LIVE_ROWS), { address: POOL, baseMint: SOL, nowMs: NOW });

  it('drops the unfinished current day and days outside the window', () => {
    expect(h.candles.map((c) => c.day)).toEqual(['2026-11-04', '2026-12-02', '2026-12-03']);
    expect(h.candles.some((c) => c.day === '2026-12-04')).toBe(false);
  });

  it('keeps exact source numbers, oldest first, in USD per 1 base coin and USD volume', () => {
    expect(h.candles[2]).toEqual({ day: '2026-12-03', open: 70.44910976830984, high: 71.5113939024448, low: 62.2533948488179, close: 68.74258442253976, volumeUsd: 220380838.98086655 });
    expect(h.priceUnit).toBe('USD per 1 SOL');
    expect(h.volumeUnit).toBe('USD');
    expect(h.base.mint).toBe(SOL);
    expect(h.quote.mint).toBe(USDC);
  });

  it('lists the missing days and never fills them with zero', () => {
    expect(h.partial).toBe(true);
    expect(h.missingDays).toHaveLength(27);
    expect(h.missingDays[0]).toBe('2026-11-05');
    expect(h.missingDays.at(-1)).toBe('2026-12-01');
    expect(h.rejectedRows).toBe(0);
    expect(h.candles.every((c) => c.volumeUsd > 0 && c.close > 0)).toBe(true);
  });

  it('names the source and the pool page', () => {
    expect(h.source).toMatch(/GeckoTerminal/);
    expect(h.sourceUrl).toBe(`https://www.geckoterminal.com/solana/pools/${POOL}`);
    expect(h.at).toBe('2026-12-04T11:08:49.000Z');
  });

  it('uses the page symbol for the unit when given', () => {
    expect(parseCandles(body(LIVE_ROWS), { address: POOL, baseMint: SOL, nowMs: NOW, baseSymbol: 'wSOL' }).priceUnit).toBe('USD per 1 wSOL');
  });
});

describe('orientation', () => {
  it('refuses an answer that prices the other coin', () => {
    expect(() => parseCandles(body(LIVE_ROWS, meta(USDC, SOL)), { address: POOL, baseMint: SOL, nowMs: NOW })).toThrow(/instead of/);
  });

  it('refuses an answer that does not name its coins', () => {
    expect(() => parseCandles({ data: { attributes: { ohlcv_list: LIVE_ROWS } } }, { address: POOL, baseMint: SOL, nowMs: NOW })).toThrow();
    expect(() => parseCandles({ meta: meta() }, { address: POOL, baseMint: SOL, nowMs: NOW })).toThrow(/no candle list/);
  });
});

describe('bad rows', () => {
  const d1 = at(2026, 11, 1);
  const parse = (rows: unknown[]) => parseCandles(body(rows), { address: POOL, baseMint: SOL, nowMs: NOW });

  it('drops rows with missing, non finite, zero or negative numbers', () => {
    const rows = [
      [d1, 1, 1, 1],
      [d1, 1, 1, 1, 1, null],
      [d1, 1, Infinity, 1, 1, 1],
      [d1, 1, 1, 1, NaN, 1],
      [d1, 0, 1, 1, 1, 1],
      [d1, 1, 1, 1, 1, -5],
      [d1, '1', 1, 1, 1, 1],
      'not a row',
    ];
    const h = parse(rows);
    expect(h.candles).toEqual([]);
    expect(h.rejectedRows).toBe(rows.length);
    expect(h.missingDays).toHaveLength(HISTORY_DAYS);
  });

  it('drops rows whose high is below the low, open or close', () => {
    expect(parse([[d1, 2, 1.5, 1, 1.2, 10]]).candles).toEqual([]);
    expect(parse([[d1, 2, 3, 2.5, 2.8, 10]]).candles).toEqual([]);
  });

  it('drops timestamps that are not 00:00 UTC', () => {
    expect(parse([[d1 + 3600, 1, 1, 1, 1, 1]]).candles).toEqual([]);
    expect(parse([[d1 + 0.5, 1, 1, 1, 1, 1]]).candles).toEqual([]);
  });

  it('shows neither of two different candles for one day', () => {
    const h = parse([flat(d1, 2), flat(d1, 3), flat(at(2026, 11, 2), 4)]);
    expect(h.candles.map((c) => c.day)).toEqual(['2026-12-02']);
    expect(h.missingDays).toContain('2026-12-01');
    expect(h.rejectedRows).toBe(2);
  });

  it('keeps a real zero volume day as zero, which differs from a missing day', () => {
    const h = parse([flat(d1, 2, 0)]);
    expect(h.candles[0].volumeUsd).toBe(0);
  });

  it('reports a full window as not partial', () => {
    const rows = historyWindow(NOW).map((d) => flat(Date.parse(`${d}T00:00:00Z`) / 1000));
    const h = parse(rows);
    expect(h.partial).toBe(false);
    expect(h.candles).toHaveLength(HISTORY_DAYS);
  });
});

describe('fetching and caching', () => {
  const full = () => body(historyWindow(NOW).map((d) => flat(Date.parse(`${d}T00:00:00Z`) / 1000)));

  it('asks once per pool, and shares one fetch between callers', async () => {
    let calls = 0;
    const get: Getter = async <T,>() => { calls++; return full() as T; };
    const [a, b] = await Promise.all([
      getPoolCandles(POOL, SOL, { get, now: () => NOW }),
      getPoolCandles(POOL, SOL, { get, now: () => NOW }),
    ]);
    await getPoolCandles(POOL, SOL, { get, now: () => NOW + 3_600_000 });
    expect(calls).toBe(1);
    expect(a.candles).toHaveLength(HISTORY_DAYS);
    expect(b.stale).toBe(false);
  });

  it('refetches after 00:00 UTC and serves the older copy marked stale when that fails', async () => {
    let fail = false;
    const get: Getter = async <T,>() => { if (fail) throw new Error('HTTP 429'); return full() as T; };
    await getPoolCandles(POOL, SOL, { get, now: () => NOW });
    fail = true;
    const next = Date.UTC(2026, 11, 5, 0, 30);
    const r = await getPoolCandles(POOL, SOL, { get, now: () => next });
    expect(r.stale).toBe(true);
    expect(r.staleReason).toMatch(/429/);
    expect(r.to).toBe('2026-12-03');
  });

  it('does not ask a failing source again within a minute', async () => {
    let calls = 0;
    const get: Getter = async () => { calls++; throw new Error('HTTP 500'); };
    await expect(getPoolCandles(POOL, SOL, { get, now: () => NOW })).rejects.toThrow(/500/);
    await expect(getPoolCandles(POOL, SOL, { get, now: () => NOW + 30_000 })).rejects.toThrow(/500/);
    expect(calls).toBe(1);
  });

  it('fetches at most MAX_ACTIVE_FETCHES pools at once and refuses the rest', async () => {
    const release: (() => void)[] = [];
    const get: Getter = <T,>() => new Promise<T>((r) => release.push(() => r(full() as T)));
    const pools = ['9wFFyRfZBsuAha4YcuxcXLKwMxJR43S7fPfQLusDBzvT', 'HJPjoWUrhoZzkNfRpHuieeFk9WcZWjwy6PBjZ81ngndJ', '7qbRF6YsyGuLUVs6Y1q64bdVrfe4ZcUUz1JRdoVNUJnm', '2QdhepnKRTLjjSqPL1PtKNwqrUkoLee5Gqs8bvZhRdMv'];
    const running = pools.slice(0, MAX_ACTIVE_FETCHES).map((p) => fetchPoolCandles(p, SOL, { get, now: () => NOW }));
    expect(activeFetches()).toBe(MAX_ACTIVE_FETCHES);
    await expect(fetchPoolCandles(pools[3], SOL, { get, now: () => NOW })).rejects.toBeInstanceOf(LpHistoryBusyError);
    release.forEach((r) => r());
    await Promise.all(running);
    expect(activeFetches()).toBe(0);
  });

  it('keeps at most MAX_CACHED_POOLS pools in memory', async () => {
    const get: Getter = async <T,>() => full() as T;
    // distinct valid 32 byte addresses: vary the last byte of a known one
    const bs58 = (await import('bs58')).default;
    const raw = bs58.decode(POOL);
    for (let i = 0; i < MAX_CACHED_POOLS + 5; i++) {
      const b = Uint8Array.from(raw);
      b[31] = i;
      b[30] = 7;
      await getPoolCandles(bs58.encode(b), SOL, { get, now: () => NOW });
    }
    expect(cachedPools()).toBe(MAX_CACHED_POOLS);
  });
});
