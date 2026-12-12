// Live: build and simulate the six moves on mainnet for real wallets found on chain. Run with LIVE=1.
// Nothing is signed or sent. Wallets are discovered here, never typed in.
import { describe, expect, it } from 'vitest';
import { PublicKey } from '@solana/web3.js';
import registry from '../../src/lib/registry.json';
import type { MoveLeg, MovePlan, MoveRequest } from '../../src/lib/types';
import { buildPlan, planBytes } from '../../src/lib/server/move/plan';
import { getConnection, withBackoff } from '../../src/lib/server/rpc';
import { callJson, KAMINO_BASE, JUP_BASE } from '../../src/lib/server/move/http';
import { jupLendPositionRaw } from '../../src/lib/server/move/jupiterLend';
import { kaminoDepositWhole } from '../../src/lib/server/move/kamino';
import { SOL_KEEP_LAMPORTS } from '../../src/lib/server/move/resolve';
import { tokenBalanceRaw } from '../../src/lib/server/move/chain';

const LIVE = process.env.LIVE === '1';
const tok = (sym: string) => registry.tokens.find((t) => t.symbol === sym)!;
const leg = (protocol: MoveLeg['protocol'], sym: string, kamino?: MoveLeg['kamino']): MoveLeg => {
  const t = tok(sym);
  return { protocol, mint: t.mint, decimals: t.decimals, symbol: t.symbol, ...(kamino ? { kamino } : {}) };
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Limit transaction reads, pace public RPC calls and stop as soon as the caller has a match. */
async function* recentTransactions(address: string, max: number) {
  const conn = getConnection();
  const sigs = await withBackoff(() => conn.getSignaturesForAddress(new PublicKey(address), { limit: 100 }));
  for (const s of sigs.filter((x) => !x.err).slice(0, max)) {
    await sleep(350);
    const tx = await withBackoff(() => conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }), 3).catch(() => null);
    if (tx?.meta && !tx.meta.err) yield tx;
  }
}

/** Only use largest accounts as a head start for receipts, never as the entire search. */
async function* holdersOf(mint: string, receipts = false) {
  const conn = getConnection();
  const seen = new Set<string>();
  const fresh = (owner: string) => {
    if (seen.has(owner)) return false;
    seen.add(owner);
    return PublicKey.isOnCurve(new PublicKey(owner).toBytes());
  };
  if (receipts) {
    try {
      const big = await withBackoff(() => conn.getTokenLargestAccounts(new PublicKey(mint)), 3, 2000);
      const infos = await withBackoff(() => conn.getMultipleParsedAccounts(big.value.map((v) => v.address)));
      for (const a of infos.value) {
        const o = (a?.data as { parsed?: { info?: { owner?: string } } })?.parsed?.info?.owner;
        if (o && fresh(o)) yield o;
      }
    } catch { /* Some RPCs disable largest accounts. Try recent balances below. */ }
  }
  let remaining = 24;
  for await (const tx of recentTransactions(mint, 32)) {
    for (const b of tx.meta?.postTokenBalances ?? []) {
      if (b.mint !== mint || !b.owner || !(Number(b.uiTokenAmount.amount) > 0) || !fresh(b.owner)) continue;
      yield b.owner;
      if (--remaining === 0) return;
    }
  }
}

/** The Kamino main market's USDC reserve with the most supplied, from Kamino's API. */
async function kaminoUsdcReserve(): Promise<string> {
  const rows = await callJson<{ reserve: string; liquidityTokenMint: string; totalSupplyUsd: string }[]>(
    `${KAMINO_BASE}/kamino-market/${registry.kaminoMainMarket}/reserves/metrics`);
  return rows.filter((r) => r.liquidityTokenMint === tok('USDC').mint).sort((a, b) => Number(b.totalSupplyUsd) - Number(a.totalSupplyUsd))[0].reserve;
}

/**
 * Wallets with a USDC deposit in that reserve: payers of recent transactions on the reserve whose logs show a
 * KLend deposit, confirmed through Kamino's own loans API. Prefers a wallet with no debt, so a withdrawal is allowed.
 */
async function kaminoDepositors(reserve: string): Promise<string[]> {
  const conn = getConnection();
  const found: { w: string; free: boolean }[] = [];
  const seen = new Set<string>();
  for await (const tx of recentTransactions(reserve, 48)) {
    if (!(tx.meta?.logMessages ?? []).some((l) => l.includes('DepositReserveLiquidityAndObligationCollateral'))) continue;
    const payer = tx.transaction.message.staticAccountKeys[0]?.toBase58();
    if (!payer || seen.has(payer) || !PublicKey.isOnCurve(new PublicKey(payer).toBytes())) continue;
    seen.add(payer);
    if (await withBackoff(() => conn.getBalance(new PublicKey(payer))) < 5_000_000) continue;
    const whole = await kaminoDepositWhole(payer, registry.kaminoMainMarket, reserve).catch(() => '0');
    if (!(Number(whole) >= 5)) continue;
    const loans = await callJson<{ obligationAddress: string }[]>(`${KAMINO_BASE}/kamino-market/${registry.kaminoMainMarket}/users/${payer}/obligations`);
    let free = true;
    for (const o of loans) {
      const l = await callJson<{ loanInfo?: { debt?: { borrows?: unknown[] } } }>(`${KAMINO_BASE}/klend/loans/${o.obligationAddress}`);
      if ((l.loanInfo?.debt?.borrows ?? []).length > 0) free = false;
    }
    found.push({ w: payer, free });
    if (free) break;
  }
  return found.sort((a, b) => Number(b.free) - Number(a.free)).map((f) => f.w);
}

function report(name: string, req: MoveRequest, p: MovePlan) {
  const units = p.simulation.map((s) => s.unitsConsumed);
  console.log(JSON.stringify({
    path: name, wallet: req.wallet, amount: req.amount, ok: p.ok, error: p.error, txs: p.transactions.length || p.simulation.length,
    bytes: planBytes(p), units, sim: p.simulation.map((s) => ({ ran: s.ran, ok: s.ok, err: s.error, solChange: s.solChange })),
    costs: p.costs, in: `${p.inAmount} ${p.inSymbol}`, out: `${p.outAmountExpected} (min ${p.outAmountMin}) ${p.outSymbol}`,
    swap: p.swap, steps: p.steps.map((s) => `${s.tx}:${s.label}`), warnings: p.warnings,
    logsTail: p.ok ? undefined : p.simulation.flatMap((s) => s.logsTail),
  }, null, 1));
}

describe.skipIf(!LIVE)('live moves on mainnet (simulation only)', () => {
  const ctx: { jl?: string; jlRoomy?: string; walletUsdc?: string; walletSol?: string; reserve?: string; kam?: string } = {};

  it('finds real wallets on chain', async () => {
    // The jlUSDC receipt coin's mint, from Jupiter's own vault list.
    const vaults = await callJson<{ address: string; assetAddress: string }[]>(`${JUP_BASE}/lend/v1/earn/tokens`);
    const jlUsdc = vaults.find((t) => t.assetAddress === tok('USDC').mint)!.address;
    const conn = getConnection();
    const usdc = tok('USDC').mint;
    for await (const h of holdersOf(jlUsdc, true)) {
      await sleep(300);
      const sol = await withBackoff(() => conn.getBalance(new PublicKey(h)));
      if (sol < (ctx.jl ? 28_000_000 : 5_000_000)) continue;
      const pos = await jupLendPositionRaw(h, usdc);
      if (pos < BigInt(20_000_000)) continue;
      ctx.jl ??= h;
      // Kamino locks about 0.023 SOL on first deposit.
      if (sol >= 28_000_000) { ctx.jlRoomy = h; break; }
    }
    for await (const h of holdersOf(usdc)) {
      await sleep(300);
      const key = new PublicKey(h);
      if (await withBackoff(() => conn.getBalance(key)) < 5_000_000) continue;
      if (await tokenBalanceRaw(conn, key, usdc) >= BigInt(1_000_000)) { ctx.walletUsdc = h; break; }
    }
    // Recent wrapped SOL activity gives us payers. Check native SOL, not their wrapped balance.
    const payers = new Set<string>();
    for await (const tx of recentTransactions(tok('SOL').mint, 20)) {
      const payer = tx.transaction.message.staticAccountKeys[0];
      if (!payer || payers.has(payer.toBase58()) || !PublicKey.isOnCurve(payer.toBytes())) continue;
      payers.add(payer.toBase58());
      const sol = await withBackoff(() => conn.getBalance(payer));
      if (BigInt(sol) >= BigInt(10_000_000) + SOL_KEEP_LAMPORTS) { ctx.walletSol = payer.toBase58(); break; }
    }
    ctx.reserve = await kaminoUsdcReserve();
    ctx.kam = (await kaminoDepositors(ctx.reserve))[0];
    console.log('wallets', JSON.stringify(ctx));
    expect(ctx.jl).toBeTruthy();
  }, 1_500_000);

  const run = async (name: string, req: () => MoveRequest | null) => {
    const r = req();
    if (!r) throw new Error(`${name}: no wallet found that holds the source`);
    await sleep(3000);       // the public APIs limit bursts
    const p = await buildPlan(r);
    report(name, r, p);
    expect(p.error ?? 'ok').toBe('ok');
    expect(p.simulation[0].ok).toBe(true);
  };
  const K = () => ({ market: registry.kaminoMainMarket, reserve: ctx.reserve! });
  const w = (k: keyof typeof ctx) => ctx[k] as string | undefined;

  it('wallet USDC to Jupiter Lend', () => run('wallet USDC -> Jupiter Lend USDC',
    () => w('walletUsdc') ? { wallet: w('walletUsdc')!, from: leg('wallet', 'USDC'), to: leg('jupiter-lend', 'USDC'), amount: '1' } : null), 180_000);
  it('Jupiter Lend USDC to wallet', () => run('Jupiter Lend USDC -> wallet',
    () => w('jl') ? { wallet: w('jl')!, from: leg('jupiter-lend', 'USDC'), to: leg('wallet', 'USDC'), amount: '10' } : null), 180_000);
  it('Jupiter Lend USDC to Kamino USDC', () => run('Jupiter Lend USDC -> Kamino USDC',
    () => w('jlRoomy') ? { wallet: w('jlRoomy')!, from: leg('jupiter-lend', 'USDC'), to: leg('kamino-lend', 'USDC', K()), amount: '10' } : null), 180_000);
  it('wallet SOL to a staking coin', () => run('wallet SOL -> JitoSOL',
    () => w('walletSol') ? { wallet: w('walletSol')!, from: leg('wallet', 'SOL'), to: leg('lst', 'JitoSOL'), amount: '0.01' } : null), 180_000);
  it('Jupiter Lend USDC to Jupiter Lend USDS', () => run('Jupiter Lend USDC -> Jupiter Lend USDS',
    () => w('jl') ? { wallet: w('jl')!, from: leg('jupiter-lend', 'USDC'), to: leg('jupiter-lend', 'USDS'), amount: '10' } : null), 180_000);
  it('Kamino USDC to Jupiter Lend USDC', () => run('Kamino USDC -> Jupiter Lend USDC',
    () => w('kam') ? { wallet: w('kam')!, from: leg('kamino-lend', 'USDC', K()), to: leg('jupiter-lend', 'USDC'), amount: '5' } : null), 180_000);
  it('Jupiter Lend USDC to wallet, max', () => run('Jupiter Lend USDC -> wallet (max)',
    () => w('jl') ? { wallet: w('jl')!, from: leg('jupiter-lend', 'USDC'), to: leg('wallet', 'USDC'), amount: 'max' } : null), 180_000);
  it('Kamino USDC to wallet, max', () => run('Kamino USDC -> wallet (max)',
    () => w('kam') ? { wallet: w('kam')!, from: leg('kamino-lend', 'USDC', K()), to: leg('wallet', 'USDC'), amount: 'max' } : null), 180_000);
});
