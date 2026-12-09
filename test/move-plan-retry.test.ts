// buildPlan tries a failed swap again with a fresh quote, leaving out the exchange that failed. Network replaced by
// saved samples and a fake connection. The wallet is the address the Jupiter swap sample was fetched for.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Connection } from '@solana/web3.js';
import jupSwap from './fixtures/jup-swap-instructions.json';
import labels from './fixtures/jup-program-id-to-label.json';
import quoteBnsol from './fixtures/jup-quote-usdc-bnsol.json';
import quoteExcluded from './fixtures/jup-quote-usdc-bnsol-excluded.json';
import bnsolFail from './fixtures/jup-log-usdc-bnsol-fail.json';
import registry from '../src/lib/registry.json';
import { buildPlan, buildPlanTraced, NO_ROUTE_TEXT, ROUTE_SIZES } from '../src/lib/server/move/plan';
import { clearCache } from '../src/lib/server/cache';
import type { MoveLeg, MoveRequest } from '../src/lib/types';

const wallet = '11111111111111111111111111111111';
const tok = (s: string) => registry.tokens.find((t) => t.symbol === s)!;
const leg = (protocol: MoveLeg['protocol'], s: string): MoveLeg => ({ protocol, mint: tok(s).mint, decimals: tok(s).decimals, symbol: s });
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
const req: MoveRequest = { wallet, from: leg('wallet', 'USDC'), to: leg('lst', 'BNSOL'), amount: '5' };

const FAIL = { err: { InstructionError: [3, { Custom: 6029 }] }, logs: bnsolFail.logsTail, unitsConsumed: 120_000, accounts: [null] };
const PASS = { err: null, logs: ['Program log: ok'], unitsConsumed: 120_000, accounts: [{ lamports: 1_000_000_000 - 5_000 }] };

let quotes: URL[] = [];
let labelFetches = 0;
let runs: ('fail' | 'pass')[] = [];
let simulated = 0;

function fakeConn(): Connection {
  return {
    getBalance: vi.fn().mockResolvedValue(1_000_000_000),
    getParsedTokenAccountsByOwner: vi.fn().mockResolvedValue({ value: [{ account: { data: { parsed: { info: { tokenAmount: { amount: '50000000' } } } } } }] }),
    getLatestBlockhash: vi.fn().mockResolvedValue({ blockhash: 'EYaX8THVNyq1BT3uTLLEgmtboyaQapp7MiEmJahyYX1v', lastValidBlockHeight: 1 }),
    getMultipleAccountsInfo: vi.fn().mockResolvedValue([]),
    getAccountInfo: vi.fn().mockResolvedValue(null),
    getSlot: vi.fn().mockResolvedValue(1),
    getRecentPrioritizationFees: vi.fn().mockResolvedValue([]),
    // Each attempt runs its first transaction once at the full limit; a pass runs it again at the tight limit.
    simulateTransaction: vi.fn().mockImplementation(async () => {
      simulated++;
      const attemptNo = quotes.length - 1;
      return { context: { slot: 1 }, value: (runs[attemptNo] ?? 'pass') === 'fail' ? FAIL : PASS };
    }),
  } as unknown as Connection;
}

beforeEach(() => {
  clearCache();
  quotes = [];
  labelFetches = 0;
  simulated = 0;
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const url = new URL(String(u));
    if (url.pathname.endsWith('/swap/v1/quote')) {
      quotes.push(url);
      return json(url.searchParams.get('excludeDexes') ? quoteExcluded : quoteBnsol);
    }
    if (url.pathname.endsWith('/swap/v1/swap-instructions')) return json(jupSwap);
    if (url.pathname.endsWith('/swap/v1/program-id-to-label')) { labelFetches++; return json(labels); }
    if (url.host.includes('geckoterminal')) return json({ data: { attributes: { token_prices: { [tok('USDC').mint]: '1', [tok('BNSOL').mint]: '150', [tok('SOL').mint]: '140' } } } });
    return new Response('{"error":"not stubbed"}', { status: 404 });
  }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe('buildPlan swap retries', () => {
  it('after the BNSOL failure, quotes again without VaultLiquidUnstake and passes', async () => {
    runs = ['fail', 'pass'];
    const t = await buildPlanTraced(req, fakeConn());
    expect(t.plan.error ?? 'ok').toBe('ok');
    expect(t.plan.ok).toBe(true);
    expect(t.attempts).toBe(2);
    expect(t.excluded).toEqual(['VaultLiquidUnstake']);
    expect(quotes).toHaveLength(2);
    expect(quotes[0].searchParams.has('excludeDexes')).toBe(false);
    expect(quotes[1].searchParams.get('excludeDexes')).toBe('VaultLiquidUnstake');
    expect(t.plan.swap?.route).toEqual(['Raydium CLMM', 'Sanctum']);
    expect(t.plan.warnings.join(' ')).not.toMatch(/again|retr/i);
    expect(t.plan.transactions.length).toBeGreaterThan(0);
  });

  it('after three failures, gives the last failure, from exactly three quotes', async () => {
    runs = ['fail', 'fail', 'fail', 'fail'];
    const t = await buildPlanTraced(req, fakeConn());
    expect(t.plan.ok).toBe(false);
    expect(t.plan.error).toBe('A swap on this route failed its own price check. Try a different amount.');
    expect(t.plan.transactions).toEqual([]);
    expect(t.plan.swap?.route).toEqual(['Raydium CLMM', 'Sanctum']);
    expect(quotes).toHaveLength(3);
    expect(t.attempts).toBe(3);
    expect(quotes[2].searchParams.get('excludeDexes')).toBe('VaultLiquidUnstake');
    expect(simulated).toBe(3);
  });

  it('makes one attempt and never fetches the label list when the first run passes', async () => {
    runs = ['pass'];
    const t = await buildPlanTraced(req, fakeConn());
    expect(t.plan.ok).toBe(true);
    expect(t.attempts).toBe(1);
    expect(quotes).toHaveLength(1);
    expect(labelFetches).toBe(0);
    expect((await buildPlan(req, fakeConn())).ok).toBe(true);
  });
});

describe('when Jupiter has no route, or the move needs a smaller one', () => {
  it('says so in a plain sentence, never with the web address of the quote', async () => {
    // Seen on 10 Dec 2026 for every pair with dfdvSOL: status 400, {"error":"No routes found","errorCode":"NO_ROUTES_FOUND"}.
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      const url = new URL(String(u));
      if (url.pathname.endsWith('/swap/v1/quote')) return new Response('{"error":"No routes found","errorCode":"NO_ROUTES_FOUND"}', { status: 400 });
      return new Response('{"error":"not stubbed"}', { status: 404 });
    }));
    const p = await buildPlan(req, fakeConn());
    expect(p.ok).toBe(false);
    expect(p.error).toBe(NO_ROUTE_TEXT);
    expect(p.error).not.toMatch(/jup\.ag|400|answered/);
    expect(p.transactions).toEqual([]);
  });

  it('keeps another failure of the quote as it was, so a real fault is not hidden as "no route"', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      const url = new URL(String(u));
      if (url.pathname.endsWith('/swap/v1/quote')) return new Response('{"error":"Amount is too small"}', { status: 400 });
      return new Response('{"error":"not stubbed"}', { status: 404 });
    }));
    const p = await buildPlan(req, fakeConn());
    expect(p.ok).toBe(false);
    expect(p.error).not.toBe(NO_ROUTE_TEXT);
    expect(p.error).toContain('Amount is too small');
  });

  it('tries the unlimited route first and steps down gently, never below 24 accounts', () => {
    expect(ROUTE_SIZES[0]).toBeUndefined();
    const sized = ROUTE_SIZES.slice(1) as number[];
    expect(sized).toEqual([...sized].sort((x, y) => y - x));
    expect(Math.min(...sized)).toBe(24);
    expect(new Set(sized).size).toBe(sized.length);
  });
});

