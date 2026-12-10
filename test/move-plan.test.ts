// buildPlan end to end with the network replaced by the saved API samples and a fake connection.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Keypair, VersionedTransaction, type Connection } from '@solana/web3.js';
import jupDeposit from './fixtures/jup-earn-deposit-ix.json';
import jupWithdraw from './fixtures/jup-earn-withdraw-ix.json';
import kaminoWithdraw400 from './fixtures/kamino-withdraw-400.json';
import registry from '../src/lib/registry.json';
import { buildPlan } from '../src/lib/server/move/plan';
import { readComputeBudget } from '../src/lib/server/move/ix';
import type { MoveLeg, MoveRequest } from '../src/lib/types';

const PLACEHOLDER = '11111111111111111111111111111111';
const wallet = Keypair.generate().publicKey.toBase58();
const tok = (s: string) => registry.tokens.find((t) => t.symbol === s)!;
const leg = (protocol: MoveLeg['protocol'], s: string, kamino?: MoveLeg['kamino']): MoveLeg =>
  ({ protocol, mint: tok(s).mint, decimals: tok(s).decimals, symbol: s, ...(kamino ? { kamino } : {}) });

/** The samples were taken with the System Program address as the signer. Put our wallet in its place. */
function asWallet<T>(body: T, signer = wallet): T {
  const swap = (a: { pubkey: string; isSigner: boolean }) => (a.isSigner && a.pubkey === PLACEHOLDER ? { ...a, pubkey: signer } : a);
  const j = body as unknown as { instructions: { accounts: { pubkey: string; isSigner: boolean }[] }[] };
  return { ...j, instructions: j.instructions.map((ix) => ({ ...ix, accounts: ix.accounts.map(swap) })) } as unknown as T;
}

let simulated: VersionedTransaction[] = [];
let routes: Record<string, () => Response>;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

function fakeConn(): Connection {
  return {
    getBalance: vi.fn().mockResolvedValue(1_000_000_000),
    getParsedTokenAccountsByOwner: vi.fn().mockResolvedValue({ value: [{ account: { data: { parsed: { info: { tokenAmount: { amount: '50000000' } } } } } }] }),
    getLatestBlockhash: vi.fn().mockResolvedValue({ blockhash: 'EYaX8THVNyq1BT3uTLLEgmtboyaQapp7MiEmJahyYX1v', lastValidBlockHeight: 454697634 }),
    getMultipleAccountsInfo: vi.fn().mockResolvedValue([]),
    getAccountInfo: vi.fn().mockResolvedValue({ lamports: 1 }),
    getSlot: vi.fn().mockResolvedValue(1),
    getRecentPrioritizationFees: vi.fn().mockResolvedValue([{ slot: 1, prioritizationFee: 0 }, { slot: 2, prioritizationFee: 1000 }]),
    simulateTransaction: vi.fn().mockImplementation(async (tx: VersionedTransaction) => {
      simulated.push(tx);
      return { context: { slot: 1 }, value: { err: null, logs: ['Program log: ok'], unitsConsumed: 60_000, accounts: [{ lamports: 1_000_000_000 - 5_000 }] } };
    }),
  } as unknown as Connection;
}

beforeEach(() => {
  simulated = [];
  routes = {
    'earn/deposit-instructions': () => json(asWallet(jupDeposit)),
    'earn/withdraw-instructions': () => json(asWallet(jupWithdraw)),
    'earn/positions': () => json([{ token: { assetAddress: tok('USDC').mint }, ownerAddress: wallet, underlyingAssets: '25000000', shares: '1' }]),
    'klend/withdraw-instructions': () => json(kaminoWithdraw400, 400),
    'kamino-market/': () => json([{ obligationAddress: wallet, humanTag: 'Vanilla' }]),
    'klend/loans/': () => json({ loanInfo: { collateral: { deposits: [{ reserve: wallet, tokenAmount: '3.5', maxWithdrawableAmount: '3.5' }] } } }),
    'geckoterminal.com': () => json({ data: { attributes: { token_prices: { [tok('USDC').mint]: '1', [tok('SOL').mint]: '140' } } } }),
  };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const hit = Object.keys(routes).find((k) => String(url).includes(k));
    return hit ? routes[hit]() : json({ error: 'not stubbed' }, 404);
  }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

const req = (over: Partial<MoveRequest> = {}): MoveRequest => ({ wallet, from: leg('wallet', 'USDC'), to: leg('jupiter-lend', 'USDC'), amount: '10', ...over });

describe('buildPlan', () => {
  it('wallet USDC into Jupiter Lend: one transaction, one compute budget pair, simulated', async () => {
    const p = await buildPlan(req(), fakeConn());
    expect(p.error ?? 'ok').toBe('ok');
    expect(p.transactions).toHaveLength(1);
    expect(p.steps).toEqual([{ kind: 'deposit', label: 'Put 10 USDC into Jupiter Lend', tx: 0 }]);
    expect(p.simulation[0]).toMatchObject({ ran: true, ok: true, unitsConsumed: 60_000 });
    const tx = VersionedTransaction.deserialize(Buffer.from(p.transactions[0], 'base64'));
    expect(tx.message.staticAccountKeys[0].toBase58()).toBe(wallet);
    expect(tx.message.header.numRequiredSignatures).toBe(1);
    const budget = tx.message.compiledInstructions.filter((ix) => tx.message.staticAccountKeys[ix.programIdIndex].toBase58().startsWith('ComputeBudget'));
    expect(budget).toHaveLength(2);
    expect(p.costs.networkFeeSol).toBeGreaterThan(0.000005);
    expect(p.costs.swapLossUsd).toBe(0);
    expect(p.approvals).toBe(1);
  });

  it('tightens the unit limit to what the first simulation used', async () => {
    const p = await buildPlan(req(), fakeConn());
    const tx = VersionedTransaction.deserialize(Buffer.from(p.transactions[0], 'base64'));
    const first = tx.message.compiledInstructions[0];
    const limit = readComputeBudget({ programId: tx.message.staticAccountKeys[first.programIdIndex], keys: [], data: Buffer.from(first.data) } as never);
    expect(limit).toEqual({ limit: Math.ceil(60_000 * 1.5) + 20_000 });
    expect(simulated).toHaveLength(2);
  });

  it('widens the unit limit and tries again when the tightened run needs more units than the first', async () => {
    const conn = fakeConn();
    let calls = 0;
    (conn.simulateTransaction as ReturnType<typeof vi.fn>).mockImplementation(async (tx: VersionedTransaction) => {
      simulated.push(tx);
      calls++;
      if (calls === 2) return { context: { slot: 1 }, value: { err: { InstructionError: [2, 'ProgramFailedToComplete'] }, logs: ['Program x failed: Computational budget exceeded'], unitsConsumed: 110_000, accounts: [null] } };
      return { context: { slot: 1 }, value: { err: null, logs: ['Program log: ok'], unitsConsumed: calls === 1 ? 60_000 : 150_000, accounts: [{ lamports: 1_000_000_000 - 5_000 }] } };
    });
    const p = await buildPlan(req(), conn);
    expect(p.error ?? 'ok').toBe('ok');
    expect(simulated).toHaveLength(3);
    const tx = VersionedTransaction.deserialize(Buffer.from(p.transactions[0], 'base64'));
    const first = tx.message.compiledInstructions[0];
    const limit = readComputeBudget({ programId: tx.message.staticAccountKeys[first.programIdIndex], keys: [], data: Buffer.from(first.data) } as never);
    expect(limit).toEqual({ limit: 2 * (Math.ceil(60_000 * 1.5) + 20_000) });
  });

  it('resolves max for Jupiter Lend from the position', async () => {
    const p = await buildPlan(req({ from: leg('jupiter-lend', 'USDC'), to: leg('wallet', 'USDC'), amount: 'max' }), fakeConn());
    expect(p.inAmount).toBe('25');
    expect(p.steps[0].kind).toBe('withdraw');
  });

  it('says plainly when the source is empty or too small', async () => {
    routes['earn/positions'] = () => json([]);
    const p = await buildPlan(req({ from: leg('jupiter-lend', 'USDC'), to: leg('wallet', 'USDC'), amount: 'max' }), fakeConn());
    expect(p).toMatchObject({ ok: false, error: 'There is no USDC in Jupiter Lend to maxx.' });
    const big = await buildPlan(req({ amount: '1000' }), fakeConn());
    expect(big.error).toBe('There is only 50 USDC in your wallet.');
  });

  it('says plainly when the wallet has no Kamino deposit', async () => {
    routes['kamino-market/'] = () => json([]);
    const k = { market: registry.kaminoMainMarket, reserve: wallet };
    const p = await buildPlan(req({ from: leg('kamino-lend', 'USDC', k), to: leg('wallet', 'USDC'), amount: '1' }), fakeConn());
    expect(p).toMatchObject({ ok: false, error: 'There is no USDC in Kamino Lend to maxx.' });
  });

  it('turns Kamino KLEND_OBLIGATION_NOT_FOUND on a found deposit into a plain sentence', async () => {
    const k = { market: registry.kaminoMainMarket, reserve: wallet };
    const p = await buildPlan(req({ from: leg('kamino-lend', 'USDC', k), to: leg('wallet', 'USDC'), amount: '1' }), fakeConn());
    expect(p).toMatchObject({ ok: false, error: 'Your Kamino deposit is held in an account that Kamino\'s transaction service cannot reach. Take it out in the Kamino app.' });
  });

  it('refuses a move when an API slips in a second signer, and returns no transaction', async () => {
    const other = Keypair.generate().publicKey.toBase58();
    routes['earn/deposit-instructions'] = () => json(asWallet(jupDeposit, other));
    const p = await buildPlan(req(), fakeConn());
    expect(p.ok).toBe(false);
    expect(p.error).toMatch(/refused this maxx for safety: An instruction asks for a second signer/);
    expect(p.transactions).toEqual([]);
    expect(simulated).toHaveLength(0);
  });

  it('refuses a move when an API names a program that is not on the list', async () => {
    const body = asWallet(jupDeposit);
    body.instructions[0] = { ...body.instructions[0], programId: Keypair.generate().publicKey.toBase58() };
    routes['earn/deposit-instructions'] = () => json(body);
    const p = await buildPlan(req(), fakeConn());
    expect(p.ok).toBe(false);
    expect(p.error).toMatch(/not on our list/);
  });
});
