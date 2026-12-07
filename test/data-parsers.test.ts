import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseChart } from '../src/lib/server/coingecko';
import { parsePools, parseTokenInfo } from '../src/lib/server/geckoterminal';
import { JUP_RATE_SOURCE, parseEarnTokens, parsePositions, type JupEarnToken } from '../src/lib/server/jupiterLend';
import { listedReserves, parseLoan, parseReserves } from '../src/lib/server/kamino';
import { llamaJupiter, llamaKamino, llamaStaking, parseLlama, watchRows } from '../src/lib/server/llama';
import { regToken } from '../src/lib/server/prices';

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const AT = '2026-12-03T00:00:00.000Z';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const WSOL = 'So11111111111111111111111111111111111111112';
const MAIN = '7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF';

describe('Jupiter Lend parser', () => {
  const vaults = parseEarnTokens(fx('jup-earn-tokens.json') as JupEarnToken[], AT);

  it('reads all 8 vaults', () => {
    expect(vaults).toHaveLength(8);
    expect(new Set(vaults.map((v) => v.receipt.symbol)).size).toBe(8);
  });

  it('compounds USDC 389 to 3.9664%', () => {
    const usdc = vaults.find((v) => v.assetMint === USDC)!;
    expect(usdc.aprPct).toBe(3.89);
    expect(usdc.rate.apy).toBeCloseTo(3.9664, 4);
    expect(usdc.rate.source).toBe(JUP_RATE_SOURCE);
    expect(usdc.rate.at).toBe(AT);
    expect(usdc.deposit.family).toBe('USD');
    expect(usdc.receipt.mint).toBe('9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D');
  });

  it('splits the reward part out in proportion', () => {
    const usdgo = vaults.find((v) => v.deposit.symbol === 'USDGO')!;
    expect(usdgo.aprPct).toBe(8.97);
    expect(usdgo.rate.rewardApy / usdgo.rate.apy).toBeCloseTo(800 / 897, 6);
    expect(usdgo.rate.baseApy + usdgo.rate.rewardApy).toBeCloseTo(usdgo.rate.apy, 9);
  });

  it('sizes vaults from totalAssets at the asset price', () => {
    const usdc = vaults.find((v) => v.assetMint === USDC)!;
    expect(usdc.tvlUsd).toBeGreaterThan(1e8);
  });

  it('drops empty positions', () => {
    expect(parsePositions(fx('jup-earn-positions-empty.json'))).toEqual([]);
  });
});

describe('Kamino parser', () => {
  const reserves = parseReserves(MAIN, fx('kamino-main-reserves.json'), AT);

  it('reads USDC reserve D6q6... as 4.18%', () => {
    const r = reserves.find((x) => x.reserve === 'D6q6wuQSrifJKZYpR1M8R4YawnLDtDsMmWM1NbBmgJ59')!;
    expect(r.rate.apy).toBeCloseTo(4.18, 2);
    expect(r.mint).toBe(USDC);
    expect(r.rate.source).toMatch(/Kamino/);
  });

  it('lists only reserves with $5M and a rate above 0', () => {
    const listed = listedReserves(reserves);
    expect(listed.length).toBe(13);
    for (const r of listed) {
      expect(r.tvlUsd!).toBeGreaterThanOrEqual(5e6);
      expect(r.rate.apy).toBeGreaterThan(0);
    }
    expect(listed.some((r) => r.symbol === 'dSOL')).toBe(false);
  });

  it('reads deposits from a loan and notes debt', () => {
    const body = { loanInfo: { collateral: { deposits: [{ reserve: 'R1', tokenMint: USDC, tokenAmount: '12.5' }, { reserve: 'R2', tokenMint: WSOL, tokenAmount: '0' }] }, debt: { borrows: [{ tokenAmount: '3' }] } } };
    expect(parseLoan('OB', body)).toEqual([{ obligation: 'OB', reserve: 'R1', mint: USDC, amount: '12.5', hasDebt: true }]);
  });
});

describe('DefiLlama matching', () => {
  const { rows } = parseLlama(fx('llama-solana-slim.json'), AT);

  it('keeps Solana rows', () => {
    expect(rows.length).toBe(466);
  });

  it('finds the Jupiter USDC Earn row', () => {
    const r = llamaJupiter(rows, USDC)!;
    expect(r.apy).toBeCloseTo(3.96644, 5);
    expect(r.apyMean30d).toBeCloseTo(4.63098, 5);
  });

  it('finds the Kamino main market USDC row by market name and rate', () => {
    expect(llamaKamino(rows, 'SOL/BTC Market', USDC, 4.1787)!.pool).toBe('d2141a59-c199-4be7-8d4b-c8223954836b');
    expect(llamaKamino(rows, null, USDC, 4.18)).toBeUndefined();
  });

  it('finds staking rows and skips lending rows with the same symbol', () => {
    expect(llamaStaking(rows, 'JitoSOL', WSOL)!.project).toBe('jito-liquid-staking');
    expect(llamaStaking(rows, 'dSOL', WSOL)!.project).toBe('drift-staked-sol');
  });

  it('watch rows: single coin, $10M or more, tracked coin, not listed, at most 15', () => {
    const w = watchRows(rows, (m) => regToken(m) !== undefined, new Set());
    expect(w.length).toBeGreaterThan(0);
    expect(w.length).toBeLessThanOrEqual(15);
    for (const r of w) {
      expect(r.tvlUsd).toBeGreaterThanOrEqual(1e7);
      expect(regToken(r.underlyingTokens[0])).toBeDefined();
    }
  });
});

describe('CoinGecko and GeckoTerminal parsers', () => {
  it('reads a chart', () => {
    const c = parseChart(fx('cg-chart-jitosol-30d-daily.json'));
    expect(c.prices.length).toBe(31);
    expect(c.marketCapUsd).toBeGreaterThan(0);
  });

  it('reads token facts', () => {
    const f = parseTokenInfo('J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', fx('gt-token-info-jitosol.json'));
    expect(f.freezeAuthority).toBe(false);
    expect(f.mintAuthority).toBe(true);
    expect(f.top10Pct).toBeCloseTo(36.4788, 4);
  });

  it('reads pools with their two coins', () => {
    const p = parsePools(fx('gt-token-pools-sol.json'));
    expect(p[0].name).toBe('MONERO / SOL');
    expect(p[0].quoteMint).toBe(WSOL);
    expect(p[0].reserveUsd).toBeGreaterThan(2e9);
  });
});

describe('CoinGecko key handling (no key exists yet, so this is the only check of the keyed paths)', () => {
  it('no key: public base, no header', async () => {
    const { cgConfig } = await import('../src/lib/server/coingecko');
    const c = cgConfig({});
    expect(c.plan).toBe('none');
    expect(c.base).toBe('https://api.coingecko.com/api/v3');
    expect(c.headers).toEqual({});
  });

  it('Demo key: public base with x-cg-demo-api-key', async () => {
    const { cgConfig } = await import('../src/lib/server/coingecko');
    const c = cgConfig({ COINGECKO_API_KEY: 'k', COINGECKO_PLAN: 'demo' });
    expect(c.base).toBe('https://api.coingecko.com/api/v3');
    expect(c.headers).toEqual({ 'x-cg-demo-api-key': 'k' });
  });

  it('Pro key: pro base with x-cg-pro-api-key, also the first guess when the plan is not stated', async () => {
    const { cgConfig } = await import('../src/lib/server/coingecko');
    for (const env of [{ COINGECKO_API_KEY: 'k', COINGECKO_PLAN: 'pro' }, { COINGECKO_API_KEY: 'k' }]) {
      const c = cgConfig(env);
      expect(c.base).toBe('https://pro-api.coingecko.com/api/v3');
      expect(c.headers).toEqual({ 'x-cg-pro-api-key': 'k' });
    }
  });

  it('GeckoTerminal moves under /onchain when a key is set', async () => {
    const { gtBase } = await import('../src/lib/server/geckoterminal');
    const saved = { ...process.env };
    try {
      delete process.env.COINGECKO_API_KEY;
      expect(gtBase().base).toBe('https://api.geckoterminal.com/api/v2');
      process.env.COINGECKO_API_KEY = 'k';
      process.env.COINGECKO_PLAN = 'demo';
      expect(gtBase().base).toBe('https://api.coingecko.com/api/v3/onchain');
      expect(gtBase().headers).toEqual({ 'x-cg-demo-api-key': 'k' });
      process.env.COINGECKO_PLAN = 'pro';
      expect(gtBase().base).toBe('https://pro-api.coingecko.com/api/v3/onchain');
      expect(gtBase().headers).toEqual({ 'x-cg-pro-api-key': 'k' });
    } finally {
      process.env = saved;
    }
  });
});
