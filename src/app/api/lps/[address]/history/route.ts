// GET /api/lps/<pool address>/history: 30 finished UTC days of price and volume for one listed pool.
// Read only research data. Not a return, not a suggestion, nothing to sign.
// The address must be a plain Solana address of a pool on the LP list (listLpPools). The coin priced is
// the pool's tokenA, by mint. Nothing else is read from the request.
// 400 bad address, 404 not a listed pool or the source has no such pool, 503 busy or rate limited,
// 502 any other source failure. Every error is {error} in plain words.
import type { LpPool } from '@/lib/lp-types';
import { HttpError } from '@/lib/server/http';
import { getPoolCandles, isPoolAddress, LpHistoryBusyError } from '@/lib/server/lp-candles';
import { after } from 'next/server';
import { listLpPools, lpRefreshRunning } from '@/lib/server/lp-pools';

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', ...extra } });

/** The listed pools, whatever shape the list comes in: an array of pools or {pools}. */
function poolsOf(list: unknown): LpPool[] {
  const rows = Array.isArray(list) ? list : (list as { pools?: unknown } | null)?.pools;
  return Array.isArray(rows) ? (rows as LpPool[]) : [];
}

export async function GET(_request: Request, ctx: { params: Promise<{ address: string }> }): Promise<Response> {
  const { address } = await ctx.params;
  if (!isPoolAddress(address)) {
    return json({ error: 'That is not a Solana pool address. Use the pool address from the LP list.' }, 400);
  }

  let pool: LpPool | undefined;
  try {
    pool = poolsOf(await listLpPools()).find((p) => p?.address === address);
    const running = lpRefreshRunning();     // keep a hosted function open until a refresh it started ends
    if (running) after(() => running.catch(() => undefined));
  } catch {
    return json({ error: 'The LP list is not ready yet, so this pool cannot be checked. Try again in a minute.' }, 503, { 'retry-after': '60' });
  }
  if (!pool) return json({ error: 'This pool is not on the LP list, so yield0r does not fetch its history.' }, 404);
  const base = pool.tokenA;
  if (!isPoolAddress(base?.mint)) return json({ error: 'This pool has no coin address on the LP list, so its price cannot be fetched.' }, 404);

  try {
    return json(await getPoolCandles(address, base.mint, { baseSymbol: base.symbol }));
  } catch (e) {
    if (e instanceof LpHistoryBusyError) return json({ error: e.message }, 503, { 'retry-after': '60' });
    if (e instanceof HttpError && e.status === 429) {
      return json({ error: 'GeckoTerminal is limiting requests right now. Try again in a minute.' }, 503, { 'retry-after': '60' });
    }
    if (e instanceof HttpError && (e.status === 404 || e.status === 400)) {
      return json({ error: `GeckoTerminal has no daily candles for this pool priced in ${base.symbol || 'its first coin'}.` }, 404);
    }
    const msg = e instanceof Error ? e.message : String(e);
    return json({ error: `The price history could not be fetched just now: ${msg.slice(0, 200)}` }, 502);
  }
}
