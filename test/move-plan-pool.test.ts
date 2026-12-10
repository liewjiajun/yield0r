// buildPlan for pool moves, with the network replaced by Raydium's samples, the saved Jupiter swap and a fake connection.
// The wallet is the address the Jupiter samples were fetched for, so their accounts line up with it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Buffer } from 'node:buffer';
import { PublicKey, VersionedTransaction, type Connection } from '@solana/web3.js';
import { AccountLayout, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import keysFixture from './fixtures/raydium-pool-keys.json';
import infoFixture from './fixtures/raydium-pool-info.json';
import state from './fixtures/raydium-pool-state.json';
import jupSwap from './fixtures/jup-swap-instructions.json';
import registry from '../src/lib/registry.json';
import { buildPlan } from '../src/lib/server/move/plan';
import { guardTransaction } from '../src/lib/server/move/guard';
import type { MoveLeg, MoveRequest } from '../src/lib/types';

const wallet = '11111111111111111111111111111111';
const K = keysFixture.data[0];
const info = infoFixture.data.find((p) => p.id === K.id)!;
const tok = (s: string) => registry.tokens.find((t) => t.symbol === s)!;
const leg = (protocol: MoveLeg['protocol'], s: string): MoveLeg => ({ protocol, mint: tok(s).mint, decimals: tok(s).decimals, symbol: s });
const poolLeg: MoveLeg = { protocol: 'raydium-lp', mint: K.mintLp.address, decimals: 9, symbol: 'SOL-USDC', pool: K.id };
const solUsd = info.mintAmountB / info.mintAmountA;      // the market agrees with the pool
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });

/** A Jupiter quote at the pool's own price less 0.1%, with 0.5% slippage. */
function quote(url: URL) {
  const inMint = url.searchParams.get('inputMint')!;
  const amount = Number(url.searchParams.get('amount'));
  const usdIn = inMint === tok('SOL').mint ? (amount / 1e9) * solUsd : amount / 1e6;
  const out = Math.floor((url.searchParams.get('outputMint') === tok('SOL').mint ? (usdIn / solUsd) * 1e9 : usdIn * 1e6) * 0.999);
  return { inputMint: inMint, outputMint: url.searchParams.get('outputMint'), inAmount: String(amount), outAmount: String(out),
    otherAmountThreshold: String(Math.floor(out * 0.995)), slippageBps: 50, priceImpactPct: '0.0001', routePlan: [{ swapInfo: { label: 'Test' } }] };
}

/** A token account as Solana returns it: this mint, held by the pool's authority, with this balance. */
function vault(mint: string, amount: bigint) {
  const data = Buffer.alloc(AccountLayout.span);
  AccountLayout.encode({
    mint: new PublicKey(mint), owner: new PublicKey(K.authority), amount, delegateOption: 0, delegate: PublicKey.default, state: 1,
    isNativeOption: 0, isNative: BigInt(0), delegatedAmount: BigInt(0), closeAuthorityOption: 0, closeAuthority: PublicKey.default,
  }, data);
  return { owner: TOKEN_PROGRAM_ID, data, lamports: 1, executable: false };
}

let simulated: VersionedTransaction[] = [];
function fakeConn(lpHeld = BigInt(5_000_000)): Connection {
  const lpAta = getAssociatedTokenAddressSync(new PublicKey(K.mintLp.address), new PublicKey(wallet));
  return {
    getBalance: vi.fn().mockResolvedValue(1_000_000_000),
    getParsedTokenAccountsByOwner: vi.fn().mockImplementation(async (_w: PublicKey, f: { mint: PublicKey }) => ({
      value: [{ pubkey: f.mint.toBase58() === K.mintLp.address ? lpAta : PublicKey.default, account: { data: { parsed: { info: { tokenAmount: { amount: f.mint.toBase58() === K.mintLp.address ? String(lpHeld) : '50000000' } } } } } }],
    })),
    getLatestBlockhash: vi.fn().mockResolvedValue({ blockhash: 'EYaX8THVNyq1BT3uTLLEgmtboyaQapp7MiEmJahyYX1v', lastValidBlockHeight: 1 }),
    // The pool is read from Solana with its two vaults in one call. Each vault holds Raydium's API reserve plus
    // what the saved pool state says the pool owes Raydium, so the reserves read from Solana equal the API's.
    getMultipleAccountsInfo: vi.fn().mockImplementation(async (keys: PublicKey[]) => {
      if (keys[0]?.toBase58() !== K.id) return [];
      const data = Buffer.from(state.data, 'base64');
      return [
        { owner: new PublicKey(state.owner), data, lamports: 1, executable: false },
        vault(K.mintA.address, BigInt(Math.round(info.mintAmountA * 1e9)) + data.readBigUInt64LE(192)),
        vault(K.mintB.address, BigInt(Math.round(info.mintAmountB * 1e6)) + data.readBigUInt64LE(200)),
      ];
    }),
    getAccountInfo: vi.fn().mockResolvedValue(null),
    getSlot: vi.fn().mockResolvedValue(1),
    getRecentPrioritizationFees: vi.fn().mockResolvedValue([]),
    simulateTransaction: vi.fn().mockImplementation(async (tx: VersionedTransaction) => {
      simulated.push(tx);
      return { context: { slot: 1 }, value: { err: null, logs: [], unitsConsumed: 80_000, accounts: [{ lamports: 1_000_000_000 - 5_000 }] } };
    }),
  } as unknown as Connection;
}

let infoBody: unknown;
beforeEach(() => {
  simulated = [];
  infoBody = infoFixture;
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const url = new URL(String(u));
    if (url.pathname.includes('/pools/key/ids')) return json(keysFixture);
    if (url.pathname.includes('/pools/info/ids')) return json(infoBody);
    if (url.pathname.endsWith('/swap/v1/quote')) return json(quote(url));
    if (url.pathname.endsWith('/swap/v1/swap-instructions')) return json(jupSwap);
    if (url.host.includes('geckoterminal')) return json({ data: { attributes: { token_prices: { [tok('USDC').mint]: '1', [tok('SOL').mint]: String(solUsd) } } } });
    return new Response('{"error":"not stubbed"}', { status: 404 });
  }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

const txs = (p: { transactions: string[] }) => p.transactions.map((t) => VersionedTransaction.deserialize(Buffer.from(t, 'base64')));

describe('buildPlan into and out of a Raydium pool', () => {
  it('wallet USDC into the SOL/USDC pool: swap half, add, the plan says where it all goes', async () => {
    const req: MoveRequest = { wallet, from: leg('wallet', 'USDC'), to: poolLeg, amount: '2' };
    const p = await buildPlan(req, fakeConn());
    expect(p.error ?? 'ok').toBe('ok');
    expect(p.steps.map((s) => s.kind)).toEqual(['swap', 'deposit']);
    expect(p.steps[1].label).toMatch(/^Add [\d.]+ SOL and [\d.]+ USDC to the SOL\/USDC pool on Raydium$/);
    expect(p).toMatchObject({ outSymbol: 'SOL-USDC', lp: { pool: K.id, a: { symbol: 'SOL' }, b: { symbol: 'USDC' } } });
    expect(Number(p.lp!.a.amount) * solUsd + Number(p.lp!.b.amount)).toBeGreaterThan(1.95);
    expect(p.waitsAs).toHaveLength(p.transactions.length);
    expect(p.outUsd!).toBeGreaterThan(0.98 * 2 - 0.05);
    expect(p.costs.totalUsd).not.toBeNull();
    for (const t of txs(p)) expect(guardTransaction(t, new PublicKey(wallet))).toEqual({ ok: true });
  });

  it('out of the pool as both coins: one remove, nothing swapped', async () => {
    const req: MoveRequest = { wallet, from: poolLeg, to: leg('wallet', 'SOL'), amount: '0.005', exitBoth: true };
    const p = await buildPlan(req, fakeConn());
    expect(p.error ?? 'ok').toBe('ok');
    expect(p.steps).toHaveLength(1);
    expect(p.steps[0].label).toMatch(/^Take [\d.]+ SOL and [\d.]+ USDC out of the SOL\/USDC pool on Raydium$/);
    expect(p.swap).toBeNull();
    expect(p.costs.swapLossUsd).toBe(0);
    expect(p.waitsAs![0]).toMatch(/^in your wallet as at least [\d.]+ SOL and [\d.]+ USDC$/);
  });

  it('refuses a stable pool, a share coin that is not the pool\'s, and more pool shares than the wallet holds', async () => {
    infoBody = { ...infoFixture, data: [{ ...info, pooltype: ['StablePool'] }] };
    const stable = await buildPlan({ wallet, from: leg('wallet', 'USDC'), to: poolLeg, amount: '2' }, fakeConn());
    expect(stable.error).toBe('This is a Raydium stable pool, which yield0r does not build for yet.');
    infoBody = infoFixture;
    const wrong = await buildPlan({ wallet, from: leg('wallet', 'USDC'), to: { ...poolLeg, mint: tok('JitoSOL').mint }, amount: '2' }, fakeConn());
    expect(wrong.error).toBe('The pool share coin named in the maxx is not this pool\'s.');
    const big = await buildPlan({ wallet, from: poolLeg, to: leg('wallet', 'USDC'), amount: '1' }, fakeConn());
    expect(big.error).toBe('There is only 0.005 SOL-USDC in a Raydium pool.');
    expect(simulated).toHaveLength(0);
  });

  it('refuses pool to pool, and exitBoth anywhere but out of a pool', async () => {
    const pp = await buildPlan({ wallet, from: poolLeg, to: { ...poolLeg, pool: K.id }, amount: '1' }, fakeConn());
    expect(pp.error).toBe('Maxxing from one pool straight into another is not built yet. Take it out to your wallet first.');
    const eb = await buildPlan({ wallet, from: leg('wallet', 'USDC'), to: poolLeg, amount: '1', exitBoth: true }, fakeConn());
    expect(eb.error).toBe('Taking both coins out as they are only applies to a maxx out of a pool.');
  });
});

describe('a move out of a pool that does not fit', () => {
  it('gives a next step: take both coins out first, then move each', async () => {
    // A swap instruction too big for any transaction, so no packing of the move fits.
    const big = { ...jupSwap, swapInstruction: { ...jupSwap.swapInstruction, data: Buffer.alloc(1300, 1).toString('base64') } };
    const base = fetch;
    vi.stubGlobal('fetch', vi.fn(async (u: string) => (new URL(String(u)).pathname.endsWith('/swap/v1/swap-instructions') ? json(big) : base(u))));
    const p = await buildPlan({ wallet, from: poolLeg, to: leg('wallet', 'SOL'), amount: '0.005' }, fakeConn());
    expect(p.ok).toBe(false);
    expect(p.error).toBe('Maxxing this pool share to SOL in your wallet takes more steps than one approval can hold. Take both coins out first, then maxx each.');
    expect(simulated).toHaveLength(0);
  });
});
