// Live: moves of up to three transactions and moves into and out of a Raydium pool, built and simulated on
// mainnet for public wallets read from the JSON file at $Y0R_WALLETS. Nothing is signed or sent. Run with LIVE=1.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PublicKey } from '@solana/web3.js';
import registry from '../../src/lib/registry.json';
import keysFixture from '../fixtures/raydium-pool-keys.json';
import type { MoveLeg, MovePlan, MoveRequest } from '../../src/lib/types';
import { buildPlan, planBytes } from '../../src/lib/server/move/plan';
import { getConnection } from '../../src/lib/server/rpc';
import { ataBalanceRaw } from '../../src/lib/server/move/chain';
import { toWhole } from '../../src/lib/server/move/units';

const LIVE = process.env.LIVE === '1';
const wallets: Record<string, string> = (() => {
  try { return process.env.Y0R_WALLETS ? JSON.parse(readFileSync(process.env.Y0R_WALLETS, 'utf8')) : {}; } catch { return {}; }
})();
const tok = (sym: string) => registry.tokens.find((t) => t.symbol === sym)!;
const leg = (protocol: MoveLeg['protocol'], sym: string): MoveLeg => ({ protocol, mint: tok(sym).mint, decimals: tok(sym).decimals, symbol: sym });
// The SOL/USDC standard pool, from Raydium's key API sample (test/fixtures/raydium-pool-keys.json, 8 Dec 2026).
const SOLUSDC = keysFixture.data[0];
const poolLeg: MoveLeg = { protocol: 'raydium-lp', mint: SOLUSDC.mintLp.address, decimals: SOLUSDC.mintLp.decimals, symbol: 'SOL-USDC', pool: SOLUSDC.id };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function report(name: string, p: MovePlan) {
  console.log(`\n=== ${name} ===\n` + JSON.stringify({
    ok: p.ok, error: p.error, steps: p.steps, bytes: planBytes(p), simulation: p.simulation.map((s) => ({ ran: s.ran, ok: s.ok, units: s.unitsConsumed, error: s.error, tail: s.ok ? undefined : s.logsTail.slice(-4) })),
    in: `${p.inAmount} ${p.inSymbol}`, out: `${p.outAmountExpected} (least ${p.outAmountMin}) ${p.outSymbol}`, outUsd: p.outUsd,
    costs: p.costs, lp: p.lp, leftover: p.leftover, waitsAs: p.waitsAs, swap: p.swap, warnings: p.warnings,
  }, null, 1));
}

/** Runs one case, or skips it with a printed reason when its wallet is missing. */
function live(name: string, who: string, make: (w: string) => Promise<MoveRequest>, check: (p: MovePlan) => void) {
  it.skipIf(!LIVE)(name, async () => {
    const w = wallets[who];
    if (!w) { console.log(`SKIPPED ${name}: no ${who} wallet in $Y0R_WALLETS`); return; }
    await sleep(1500);
    const p = await buildPlan(await make(w));
    report(name, p);
    check(p);
  }, 300_000);
}

const simulatedFirst = (p: MovePlan) => {
  expect(p.error ?? 'ok').toBe('ok');
  expect(p.simulation[0]).toMatchObject({ ran: true, ok: true });
  expect(p.waitsAs).toHaveLength(p.transactions.length);
  for (const b of planBytes(p)) expect(b).toBeLessThanOrEqual(1232);
};

describe('moves between any two kinds of place (live)', () => {
  live('1. Jupiter Lend USDC to JitoSOL', 'JL',
    async (w) => ({ wallet: w, from: leg('jupiter-lend', 'USDC'), to: leg('lst', 'JitoSOL'), amount: '5' }),
    (p) => { simulatedFirst(p); expect(p.transactions.length).toBeGreaterThanOrEqual(1); });

  live('3. wallet USDC into the SOL/USDC pool', 'LPADD',
    async (w) => ({ wallet: w, from: leg('wallet', 'USDC'), to: poolLeg, amount: '2' }),
    (p) => { simulatedFirst(p); expect(p.lp?.pool).toBe(SOLUSDC.id); expect(p.steps.at(-1)?.label).toMatch(/to the SOL\/USDC pool on Raydium$/); });

  const smallLp = async (w: string) => {
    const held = await ataBalanceRaw(getConnection(), new PublicKey(w), poolLeg.mint);
    const want = BigInt(5_000_000);          // 0.005 of the pool share coin, about one dollar on 8 Dec 2026
    return toWhole(held < want ? held : want, poolLeg.decimals);
  };
  live('5a. SOL/USDC pool out to the wallet as both coins', 'LPREM',
    async (w) => ({ wallet: w, from: poolLeg, to: leg('wallet', 'SOL'), amount: await smallLp(w), exitBoth: true }),
    (p) => { simulatedFirst(p); expect(p.transactions).toHaveLength(1); expect(p.lp?.a.symbol).toBe('SOL'); });

  live('5b. SOL/USDC pool out to Jupiter Lend USDC', 'LPREM',
    async (w) => ({ wallet: w, from: poolLeg, to: leg('jupiter-lend', 'USDC'), amount: await smallLp(w) }),
    (p) => { simulatedFirst(p); expect(p.outSymbol).toBe('USDC'); });

  live('6. Jupiter Lend USDC into the SOL/USDC pool', 'JL',
    async (w) => ({ wallet: w, from: leg('jupiter-lend', 'USDC'), to: poolLeg, amount: '5' }),
    (p) => { simulatedFirst(p); expect(p.outSymbol).toBe('SOL-USDC'); });

  live('7. wallet USDS into the SOL/USDC pool (two swaps, or a plain refusal)', 'USDS',
    async (w) => ({ wallet: w, from: leg('wallet', 'USDS'), to: poolLeg, amount: '2' }),
    (p) => { if (!p.ok) expect(p.error).toMatch(/takes more steps than one approval can hold|away from the market price|not enough SOL/); else simulatedFirst(p); });
});
