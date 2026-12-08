// Live: SOL into the largest staking coin from CoinGecko's category that is movable (counted pool
// depth of at least $1M). Built and simulated on mainnet; nothing is signed or sent. Run with LIVE=1.
// The coin and the wallet are found here from live data, never typed in.
import { describe, expect, it } from 'vitest';
import { PublicKey } from '@solana/web3.js';
import registry from '../../src/lib/registry.json';
import type { MoveRequest } from '../../src/lib/types';
import { gtTokenPools } from '../../src/lib/server/geckoterminal';
import { buildPlan, planBytes } from '../../src/lib/server/move/plan';
import { regToken, WSOL, type RegToken } from '../../src/lib/server/prices';
import { CG_CATEGORY_SEEN, realPoolsUsd, stakingActionable } from '../../src/lib/server/risk';
import { getConnection, withBackoff } from '../../src/lib/server/rpc';

const LIVE = process.env.LIVE === '1';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isReg = (m: string) => regToken(m) !== undefined;

/** Pools for a mint, waiting and asking again when the keyless API says 429. */
async function pools(mint: string) {
  for (let i = 0; ; i++) {
    try {
      return await gtTokenPools(mint, 'high');
    } catch (e) {
      if (i >= 4) throw e;
      await sleep(20_000 * (i + 1));
    }
  }
}

/**
 * The largest category coin that is movable, with its counted pool depth. The tool appended the
 * category coins largest market cap first, so the first movable one is the largest.
 */
async function largestMovable(): Promise<{ t: RegToken; depth: number } | null> {
  for (const t of (registry.tokens as RegToken[]).filter((x) => x.seenIn.includes(CG_CATEGORY_SEEN))) {
    const depth = realPoolsUsd(await pools(t.mint), isReg).usd;
    console.log('depth', t.symbol, Math.round(depth), stakingActionable(t, depth) ? 'movable' : 'compare only');
    if (stakingActionable(t, depth)) return { t, depth };
    await sleep(4000);
  }
  return null;
}

/** A wallet that recently paid for a transaction touching `mint` and holds at least 0.05 SOL. */
async function solWallet(mint: string): Promise<string | null> {
  const conn = getConnection();
  const sigs = await withBackoff(() => conn.getSignaturesForAddress(new PublicKey(mint), { limit: 60 }));
  for (const s of sigs.filter((x) => !x.err)) {
    const tx = await withBackoff(() => conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }), 6).catch(() => null);
    const payer = tx?.transaction.message.staticAccountKeys[0];
    await sleep(200);
    if (!payer || !PublicKey.isOnCurve(payer.toBytes())) continue;
    const lamports = await withBackoff(() => conn.getBalance(payer));
    if (lamports >= 50_000_000) return payer.toBase58();
  }
  return null;
}

describe.skipIf(!LIVE)('live: SOL into a staking coin from the CoinGecko category (simulation only)', () => {
  it('builds and simulates the move', async () => {
    const found = await largestMovable();
    if (!found) {
      console.log('no category coin is movable today, so there is no move to test');
      return;
    }
    const { t, depth } = found;
    const wallet = await solWallet(t.mint);
    expect(wallet).toBeTruthy();
    const sol = regToken(WSOL)!;
    const req: MoveRequest = {
      wallet: wallet!, amount: '0.01',
      from: { protocol: 'wallet', mint: sol.mint, decimals: sol.decimals, symbol: sol.symbol },
      to: { protocol: 'lst', mint: t.mint, decimals: t.decimals, symbol: t.symbol },
    };
    const p = await buildPlan(req);
    console.log(JSON.stringify({
      coin: t.symbol, mint: t.mint, depthUsd: Math.round(depth), wallet, ok: p.ok, error: p.error,
      in: `${p.inAmount} ${p.inSymbol}`, out: `${p.outAmountExpected} (min ${p.outAmountMin}) ${p.outSymbol}`,
      swap: p.swap, costs: p.costs, bytes: planBytes(p), steps: p.steps.map((s) => `${s.tx}:${s.label}`),
      sim: p.simulation.map((s) => ({ ran: s.ran, ok: s.ok, units: s.unitsConsumed, solChange: s.solChange, err: s.error })),
      warnings: p.warnings,
    }, null, 1));
    expect(p.error ?? 'ok').toBe('ok');
    expect(p.simulation[0].ok).toBe(true);
  }, 600_000);
});
