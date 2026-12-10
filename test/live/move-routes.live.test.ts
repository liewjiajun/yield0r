// Live: the routes that failed in the 10 Dec 2026 audit, built and simulated on mainnet for public wallets read from
// the JSON file at $Y0R_WALLETS. Nothing is signed or sent. Run with LIVE=1. Venue details (Kamino market and reserve,
// mints, decimals) come from the running site's /api/yields, with the registry as the fallback for coins.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PublicKey } from '@solana/web3.js';
import registry from '../../src/lib/registry.json';
import keysFixture from '../fixtures/raydium-pool-keys.json';
import type { MoveLeg, MovePlan, MoveRequest } from '../../src/lib/types';
import { buildPlanTraced, planBytes, type PlanTrace } from '../../src/lib/server/move/plan';
import { getConnection } from '../../src/lib/server/rpc';
import { ataBalanceRaw } from '../../src/lib/server/move/chain';
import { toWhole } from '../../src/lib/server/move/units';
import { decideRetry, programLabels } from '../../src/lib/server/move/swapRetry';
import bnsolFail from '../fixtures/jup-log-usdc-bnsol-fail.json';

const LIVE = process.env.LIVE === '1';
const SITE = process.env.Y0R_SITE ?? 'http://127.0.0.1:4477';
const wallets: Record<string, string> = (() => {
  try { return process.env.Y0R_WALLETS ? JSON.parse(readFileSync(process.env.Y0R_WALLETS, 'utf8')) : {}; } catch { return {}; }
})();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Venue { id: string; protocol: string; deposit: { mint: string; symbol: string; decimals: number }; receipt: { mint: string; symbol: string; decimals: number } | null; kamino?: { market: string; reserve: string } }
let venues: Venue[] | null = null;
async function loadVenues(): Promise<Venue[]> {
  if (!venues) {
    const res = await fetch(`${SITE}/api/yields`, { signal: AbortSignal.timeout(90_000) });
    venues = ((await res.json()) as { venues: Venue[] }).venues;
  }
  return venues;
}

const tok = (sym: string) => {
  const t = registry.tokens.find((x) => x.symbol === sym);
  if (!t) throw new Error(`${sym} is not in the registry`);
  return t;
};
const walletLeg = (sym: string): MoveLeg => ({ protocol: 'wallet', mint: tok(sym).mint, decimals: tok(sym).decimals, symbol: sym });
async function stakingLeg(sym: string): Promise<MoveLeg> {
  const v = (await loadVenues()).find((x) => x.protocol === 'lst' && x.receipt?.symbol === sym);
  const c = v?.receipt ?? tok(sym);
  return { protocol: 'lst', mint: c.mint, decimals: c.decimals, symbol: sym };
}
async function kaminoLeg(sym: string): Promise<MoveLeg> {
  const v = (await loadVenues()).find((x) => x.protocol === 'kamino-lend' && x.deposit.symbol === sym && x.kamino);
  if (!v) throw new Error(`No ${sym} on Kamino Lend in ${SITE}/api/yields`);
  return { protocol: 'kamino-lend', mint: v.deposit.mint, decimals: v.deposit.decimals, symbol: sym, kamino: v.kamino };
}

// The SOL/USDC standard pool, from Raydium's key API sample (test/fixtures/raydium-pool-keys.json, 8 Dec 2026).
const SOLUSDC = keysFixture.data[0];
const poolLeg: MoveLeg = { protocol: 'raydium-lp', mint: SOLUSDC.mintLp.address, decimals: SOLUSDC.mintLp.decimals, symbol: 'SOL-USDC', pool: SOLUSDC.id };

function report(name: string, t: PlanTrace) {
  const p = t.plan;
  console.log(`\n=== ${name} ===\n` + JSON.stringify({
    ok: p.ok, error: p.error ?? null, attempts: t.attempts, excluded: t.excluded, bytes: planBytes(p), route: p.swap?.route ?? [],
    out: `${p.outAmountExpected} (least ${p.outAmountMin}) ${p.outSymbol}`,
    simulation: p.simulation.map((s) => ({ ran: s.ran, ok: s.ok, units: s.unitsConsumed, error: s.error, tail: s.ok ? undefined : s.logsTail.slice(-5) })),
  }, null, 1));
}

/** Runs one case, or skips it with a printed reason when its wallet is missing. Cases run 3 seconds apart. */
function live(name: string, who: string, make: (w: string) => Promise<MoveRequest>, check: (p: MovePlan) => void) {
  it.skipIf(!LIVE)(name, async () => {
    const w = wallets[who];
    if (!w) { console.log(`SKIPPED ${name}: no ${who} wallet in $Y0R_WALLETS`); return; }
    await sleep(3000);
    const t = await buildPlanTraced(await make(w));
    report(name, t);
    check(t.plan);
  }, 300_000);
}

const passed = (p: MovePlan) => {
  expect(p.error ?? 'ok').toBe('ok');
  expect(p.simulation[0]).toMatchObject({ ran: true, ok: true });
  for (const b of planBytes(p)) expect(b).toBeLessThanOrEqual(1232);
};

const smallLp = async (w: string) => {
  const held = await ataBalanceRaw(getConnection(), new PublicKey(w), poolLeg.mint);
  const want = BigInt(5_000_000);          // 0.005 of the pool share coin
  return toWhole(held < want ? held : want, poolLeg.decimals);
};

describe('routes that failed in the 10 Dec 2026 audit (live)', () => {
  live('1. wallet USDC 5 to BNSOL staking', 'LPADD',
    async (w) => ({ wallet: w, from: walletLeg('USDC'), to: await stakingLeg('BNSOL'), amount: '5' }), passed);

  live('2. wallet USDC 5 to vSOL on Kamino Lend', 'LPADD',
    async (w) => ({ wallet: w, from: walletLeg('USDC'), to: await kaminoLeg('vSOL'), amount: '5' }), passed);

  live('3. wallet SOL 0.05 to USDC on Kamino Lend', 'LPADD',
    async (w) => ({ wallet: w, from: walletLeg('SOL'), to: await kaminoLeg('USDC'), amount: '0.05' }), passed);

  live('4. SOL/USDC pool share 0.005 to PYUSD on Kamino Lend (passes, or the new sentence)', 'LPREM',
    async (w) => ({ wallet: w, from: poolLeg, to: await kaminoLeg('PYUSD'), amount: await smallLp(w) }),
    (p) => {
      if (p.ok) passed(p);
      else expect(p.error).toBe('Maxxing this pool share to PYUSD on Kamino Lend takes more steps than one approval can hold. Take both coins out first, then maxx each.');
    });

  it.skipIf(!LIVE)('5. Jupiter\'s live label list names the exchange in the BNSOL failure', async () => {
    const labels = await programLabels();
    console.log(`\n=== 5. label list ===\n${labels ? Object.keys(labels).length : 'none'} entries; decision for the BNSOL log: ${JSON.stringify(decideRetry(bnsolFail.logsTail, labels))}`);
    expect(decideRetry(bnsolFail.logsTail, labels)).toEqual({ retry: true, exclude: 'VaultLiquidUnstake' });
  }, 60_000);
});
