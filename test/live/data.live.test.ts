// Live checks against the real sources, through the data layer's own modules.
// Run with: LIVE=1 npx vitest run test/live/data.live.test.ts
// The wallet is found on chain (largest holders of the jlUSDC receipt coin), never typed in.
import { PublicKey } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { fetchJupVaults } from '../../src/lib/server/jupiterLend';
import { fetchKaminoReserves, listedReserves } from '../../src/lib/server/kamino';
import { fetchLlama } from '../../src/lib/server/llama';
import { measureStakeNow } from '../../src/lib/server/lst';
import { buildPortfolio } from '../../src/lib/server/portfolio';
import { getPricesUsd } from '../../src/lib/server/prices';
import { getConnection, withBackoff } from '../../src/lib/server/rpc';
import { buildYields } from '../../src/lib/server/venues';

const live = process.env.LIVE === '1' ? describe : describe.skip;
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const WSOL = 'So11111111111111111111111111111111111111112';
const log = (...a: unknown[]) => console.log('[live]', ...a);

/**
 * A wallet (on the ed25519 curve, not a program account) holding jlUSDC, found on chain.
 * First the largest jlUSDC accounts; the public RPC often refuses that call (429), so then the
 * owners in the receipt coin's recent transactions.
 */
async function findJupiterWallet(receiptMint: string): Promise<{ wallet: string; how: string }> {
  const conn = getConnection();
  const mint = new PublicKey(receiptMint);
  const isWallet = (o: string | undefined) => !!o && PublicKey.isOnCurve(new PublicKey(o).toBytes());
  try {
    const largest = await withBackoff(() => conn.getTokenLargestAccounts(mint), 3, 2000);
    const infos = await withBackoff(() => conn.getMultipleParsedAccounts(largest.value.slice(0, 20).map((a) => a.address)), 4, 2000);
    for (const acc of infos.value) {
      const owner = (acc?.data as { parsed?: { info?: { owner?: string } } } | undefined)?.parsed?.info?.owner;
      if (isWallet(owner)) return { wallet: owner!, how: 'largest jlUSDC accounts' };
    }
  } catch (e) {
    log('getTokenLargestAccounts failed, trying recent transactions:', e instanceof Error ? e.message.slice(0, 80) : e);
  }
  const sigs = await withBackoff(() => conn.getSignaturesForAddress(mint, { limit: 25 }), 4, 2000);
  let best: { owner: string; amount: number } | null = null;
  for (const s of sigs.filter((x) => !x.err).slice(0, 12)) {
    const tx = await withBackoff(() => conn.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 1 }), 4, 3000).catch(() => null);
    for (const b of tx?.meta?.postTokenBalances ?? []) {
      const amount = b.uiTokenAmount.uiAmount ?? 0;
      if (b.mint === receiptMint && isWallet(b.owner) && amount > 1 && (!best || amount > best.amount)) best = { owner: b.owner!, amount };
    }
    if (best) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  if (!best) throw new Error('No wallet holding jlUSDC was found on chain.');
  return { wallet: best.owner, how: 'recent jlUSDC transactions' };
}

live('data layer against live sources', () => {
  it('Jupiter Lend: at least 8 vaults with sane rates', async () => {
    const { vaults } = await fetchJupVaults();
    expect(vaults.length).toBeGreaterThanOrEqual(8);
    for (const v of vaults) {
      expect(v.rate.apy).toBeGreaterThanOrEqual(0);
      expect(v.rate.apy).toBeLessThan(40);
    }
    log('jupiter vaults', vaults.map((v) => `${v.deposit.symbol} ${v.rate.apy.toFixed(2)}%`).join(', '));
  });

  it('Kamino: main market has listed reserves including USDC', async () => {
    const { reserves } = await fetchKaminoReserves();
    const listed = listedReserves(reserves);
    expect(listed.some((r) => r.mint === USDC)).toBe(true);
    log('kamino listed', listed.length, 'of', reserves.length);
  });

  it('DefiLlama: Solana rows only', async () => {
    const { rows } = await fetchLlama();
    expect(rows.length).toBeGreaterThan(1000);
    log('llama solana rows', rows.length);
  }, 60_000);

  it('prices: CoinGecko first, GeckoTerminal for the rest', async () => {
    const p = await getPricesUsd([USDC, WSOL, 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn']);
    expect(p[USDC].usd).toBeGreaterThan(0.95);
    expect(p[USDC].usd).toBeLessThan(1.05);
    expect(p[WSOL].usd).toBeGreaterThan(1);
    expect(p[USDC].source).toBe('CoinGecko');
    log('prices', Object.entries(p).map(([m, x]) => `${m.slice(0, 4)} $${x.usd} ${x.source}`).join(', '));
  }, 60_000);

  it('JitoSOL staking rate measured from 30 days of CoinGecko prices', async () => {
    const m = await measureStakeNow('jito-staked-sol', 'high');
    expect(m.growth).not.toBeNull();
    expect(m.growth!.n).toBeGreaterThanOrEqual(25);
    expect(m.growth!.apy).toBeGreaterThan(2);
    expect(m.growth!.apy).toBeLessThan(15);
    log('JitoSOL measured', m.growth!.apy.toFixed(3), '% r2', m.growth!.r2.toFixed(3), 'hourly r2', m.hourlyR2?.toFixed(3), 'dip', m.dipPct?.toFixed(3), 'trusted', m.trusted, m.problem ?? '');
  }, 90_000);

  it('/api/yields body: venues with sources, times and sentence flags', async () => {
    const y = await buildYields(8000);
    const by = (p: string) => y.venues.filter((v) => v.protocol === p);
    expect(by('jupiter-lend').length).toBeGreaterThanOrEqual(8);
    expect(by('kamino-lend').length).toBeGreaterThan(0);
    expect(by('lst').length).toBeGreaterThan(0);
    for (const v of y.venues) {
      expect(v.rate.source.length).toBeGreaterThan(0);
      expect(Number.isNaN(Date.parse(v.rate.at))).toBe(false);
      for (const f of v.risk) {
        expect(f.text).toMatch(/\.$/);
        expect(f.text).toMatch(/\d/);
      }
    }
    log('venues', y.venues.length, 'by kind', ['jupiter-lend', 'kamino-lend', 'lst', 'watch'].map((p) => `${p} ${by(p).length}`).join(', '));
    log('top 3', y.venues.slice(0, 3).map((v) => `${v.name} ${v.rate.apy.toFixed(2)}% (${v.rate.source})`).join(' | '));
    log('warnings', y.warnings);
  }, 60_000);

  it('/api/portfolio body for a real wallet with a Jupiter Lend USDC position', async () => {
    const { vaults } = await fetchJupVaults();
    const jl = vaults.find((v) => v.assetMint === USDC)!;
    const { wallet, how } = await findJupiterWallet(jl.receipt.mint);
    log('wallet found via', how);
    const p = await buildPortfolio(wallet);
    const jup = p.holdings.filter((h) => h.id === `jupiter-lend:${USDC}`);
    expect(jup).toHaveLength(1);
    expect(jup[0].usd).toBeGreaterThan(0);
    expect(p.holdings.some((h) => h.token.mint === jl.receipt.mint)).toBe(false);
    const forJup = p.suggestions.filter((s) => s.holdingId === jup[0].id);
    const reason = p.warnings.find((w) => /USDC/.test(w) && /venue|beats|already/.test(w));
    expect(forJup.length > 0 || reason !== undefined).toBe(true);
    log('wallet', `${wallet.slice(0, 4)}...${wallet.slice(-4)}`, 'total $', p.totalUsd?.toFixed(2), 'earning/yr $', p.earningPerYearUsd?.toFixed(2), 'best/yr $', p.bestPerYearUsd?.toFixed(2), 'holdings', p.holdings.length, 'other', p.otherTokens);
    log('jupiter USDC holding', jup[0].amount, 'USDC', `$${jup[0].usd?.toFixed(2)}`, `${jup[0].currentApy.toFixed(2)}%`);
    log('suggestions', forJup.map((s) => `${s.venueId} +${s.apyGain.toFixed(2)} pts: ${s.note}`), reason ?? '');
    log('warnings', p.warnings);
  }, 240_000);
});
