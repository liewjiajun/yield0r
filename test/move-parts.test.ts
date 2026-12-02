import { describe, expect, it } from 'vitest';
import { Keypair, PublicKey } from '@solana/web3.js';
import { NATIVE_MINT, getAssociatedTokenAddressSync, ASSOCIATED_TOKEN_PROGRAM_ID } from '@solana/spl-token';
import jupDeposit from './fixtures/jup-earn-deposit-ix.json';
import jupWithdraw from './fixtures/jup-earn-withdraw-ix.json';
import jupSwap from './fixtures/jup-swap-instructions.json';
import kaminoDeposit from './fixtures/kamino-deposit-ix.json';
import registry from '../src/lib/registry.json';
import { fromJupiter, fromKamino, lookupTableSlot, type JupIx, type KaminoIx } from '../src/lib/server/move/ix';
import { openRecipient } from '../src/lib/server/move/jupiterLend';
import { rentLamports, expectedNativeLamports } from '../src/lib/server/move/costs';
import { unwrapsItself, wrapsItself, wrapIxs, unwrapIx } from '../src/lib/server/move/wsol';
import { groupUnits, DEFAULT_UNITS_PER_IX } from '../src/lib/server/move/pack';
import { tightLimit, txFeeLamports } from '../src/lib/server/move/fee';
import type { MoveLeg } from '../src/lib/types';

// The fixtures were fetched for the System Program address as the wallet.
const FIXTURE_WALLET = new PublicKey('11111111111111111111111111111111');

describe('Jupiter Lend receiving account', () => {
  it('opens the jlUSDC account a deposit pays into, derived from the fixture', () => {
    const ix = fromJupiter(jupDeposit.instructions[0] as JupIx);
    const open = openRecipient(ix, FIXTURE_WALLET, 6)!;
    expect(open.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)).toBe(true);
    expect(open.keys[1].pubkey.equals(ix.keys[2].pubkey)).toBe(true);
    expect(open.keys[3].pubkey.toBase58()).toBe('9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D');   // jlUSDC
    expect(open.data[0]).toBe(1);   // idempotent: does nothing when the account exists
  });

  it('opens the USDC account a withdrawal pays into', () => {
    const ix = fromJupiter(jupWithdraw.instructions[0] as JupIx);
    const open = openRecipient(ix, FIXTURE_WALLET, 5)!;
    expect(open.keys[3].pubkey.toBase58()).toBe(registry.tokens.find((t) => t.symbol === 'USDC')!.mint);
  });

  it('opens nothing when the account is not the wallet\'s standard one', () => {
    const ix = fromJupiter(jupDeposit.instructions[0] as JupIx);
    expect(openRecipient(ix, Keypair.generate().publicKey, 6)).toBeNull();
  });
});

describe('wrapped SOL', () => {
  const wallet = FIXTURE_WALLET;
  it('sees that Jupiter swap wraps and unwraps by itself', () => {
    const ixs = [...(jupSwap.setupInstructions as JupIx[]), jupSwap.cleanupInstruction as JupIx].map(fromJupiter);
    expect(wrapsItself(ixs, wallet)).toBe(true);
    expect(unwrapsItself(ixs, wallet)).toBe(true);
  });

  it('sees that a USDC Kamino deposit does neither', () => {
    const ixs = (kaminoDeposit.instructions as KaminoIx[]).map(fromKamino);
    expect(wrapsItself(ixs, wallet)).toBe(false);
    expect(unwrapsItself(ixs, wallet)).toBe(false);
  });

  it('builds its own wrap and unwrap with standard token instructions', () => {
    const w = Keypair.generate().publicKey;
    const ata = getAssociatedTokenAddressSync(NATIVE_MINT, w);
    expect(wrapsItself(wrapIxs(w, BigInt(1000)), w)).toBe(true);
    expect(unwrapsItself([unwrapIx(w)], w)).toBe(true);
    expect(unwrapIx(w).keys[0].pubkey.equals(ata)).toBe(true);
  });
});

describe('Kamino first deposit', () => {
  it('reads the recent slot in its lookup table instruction', () => {
    const ixs = (kaminoDeposit.instructions as KaminoIx[]).map(fromKamino);
    expect(lookupTableSlot(ixs)).toBe(476656806);
    expect(lookupTableSlot(ixs.slice(3))).toBeNull();
  });
});

describe('unit limits and fees', () => {
  it('uses what the API asked for, else the runtime default per instruction', () => {
    const kam = (kaminoDeposit.instructions as KaminoIx[]).map(fromKamino);
    expect(groupUnits({ kind: 'deposit', ixs: kam, lookupTables: [] })).toBe(1_000_000);
    const lend = (jupDeposit.instructions as JupIx[]).map(fromJupiter);
    expect(groupUnits({ kind: 'deposit', ixs: lend, lookupTables: [] })).toBe(DEFAULT_UNITS_PER_IX);
  });

  it('leaves room above the simulated units and prices one signature', () => {
    expect(tightLimit(100_000)).toBe(170_000);
    expect(tightLimit(41_000)).toBeGreaterThan(60_700);      // the swing seen on one Jupiter Lend withdrawal
    expect(tightLimit(2_000_000)).toBe(1_400_000);
    expect(txFeeLamports(125_000, BigInt(1000))).toBe(5_000 + 125);
  });
});

describe('rent', () => {
  const sol: MoveLeg = { protocol: 'wallet', mint: registry.wsol, decimals: 9, symbol: 'SOL' };
  const jito: MoveLeg = { protocol: 'lst', mint: registry.tokens.find((t) => t.symbol === 'JitoSOL')!.mint, decimals: 9, symbol: 'JitoSOL' };
  it('is the SOL lost beyond the fee and the SOL the move itself sends', () => {
    // Seen live: 0.1 SOL to JitoSOL, wallet down 0.10149344 SOL, fee 5,000 lamports, one token account opened.
    const native = expectedNativeLamports(sol, jito, BigInt(100_000_000), BigInt(76_000_000));
    expect(native).toBe(BigInt(-100_000_000));
    expect(rentLamports({ simulatedFeeLamports: 5_000, observedSolChangeLamports: -101_493_440, expectedNativeLamports: native })).toBe(1_488_440);
  });

  it('is never negative and unknown without a simulation', () => {
    expect(rentLamports({ simulatedFeeLamports: 5_000, observedSolChangeLamports: 2_000_000, expectedNativeLamports: BigInt(0) })).toBe(0);
    expect(rentLamports({ simulatedFeeLamports: 5_000, observedSolChangeLamports: null, expectedNativeLamports: BigInt(0) })).toBeNull();
  });
});
