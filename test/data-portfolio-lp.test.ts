// buildPortfolio with every outside source replaced by fixtures: a wallet with a Raydium pool share and one without.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Venue } from '../src/lib/types';

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const share = fx('lp-wallet-share.json');
const cgBal = fx('cg-wallet-balances.json');
const cgPrice = fx('cg-simple-price.json');

const state = vi.hoisted(() => ({
  lamports: 0, accounts: [] as { mint: string; amount: string }[], raydium: null as null | (() => Promise<unknown>),
  prices: {} as Record<string, number>, venues: [] as Venue[], wallet: null as null | { address: string; symbol: string; valueUsd: number | null }[],
  lpCalls: 0,
}));

vi.mock('../src/lib/server/rpc', async (orig) => ({
  ...(await orig<typeof import('../src/lib/server/rpc')>()),
  getConnection: () => ({
    getBalance: async () => state.lamports,
    getParsedTokenAccountsByOwner: async (_o: unknown, f: { programId: { toBase58(): string } }) => ({
      value: f.programId.toBase58().startsWith('Tokenkeg')
        ? state.accounts.map((a) => ({ account: { data: { parsed: { info: { mint: a.mint, tokenAmount: { amount: a.amount } } } } } }))
        : [],
    }),
  }),
}));
vi.mock('../src/lib/server/http', async (orig) => ({
  ...(await orig<typeof import('../src/lib/server/http')>()),
  getJson: async (url: string) => {
    if (!url.includes('/pools/info/lps')) throw new Error(`unexpected ${url}`);
    state.lpCalls++;
    return state.raydium!();
  },
}));
vi.mock('../src/lib/server/jupiterLend', async (orig) => ({
  ...(await orig<typeof import('../src/lib/server/jupiterLend')>()),
  fetchJupPositions: async () => [], fetchJupVaults: async () => ({ vaults: [], at: '' }),
}));
vi.mock('../src/lib/server/kamino', async (orig) => ({
  ...(await orig<typeof import('../src/lib/server/kamino')>()),
  fetchKaminoDeposits: async () => ({ deposits: [], skipped: 0 }), fetchKaminoReserves: async () => ({ reserves: [], at: '' }),
}));
vi.mock('../src/lib/server/venues', async (orig) => ({
  ...(await orig<typeof import('../src/lib/server/venues')>()),
  buildYields: async () => ({ at: '', venues: state.venues, warnings: [], attribution: [] }),
}));
vi.mock('../src/lib/server/coingecko', async (orig) => ({
  ...(await orig<typeof import('../src/lib/server/coingecko')>()),
  cgWalletBalances: async () => state.wallet,
}));
vi.mock('../src/lib/server/prices', async (orig) => {
  const real = await orig<typeof import('../src/lib/server/prices')>();
  return { ...real, getPricesUsd: async (mints: string[]) => Object.fromEntries(mints.filter((m) => m in state.prices).map((m) => [m, { usd: state.prices[m], source: 'CoinGecko', at: '' }])) };
});

const { buildPortfolio } = await import('../src/lib/server/portfolio');
const { LP_FAILED_WARNING } = await import('../src/lib/server/lp-holdings');
const { regToken, tokenInfo, WSOL } = await import('../src/lib/server/prices');

const pool = share.raydium.data[0];
const USDC = pool.mintB.address as string;
const LP = pool.lpMint.address as string;
const usdcVenue = (): Venue => {
  const t = tokenInfo(regToken(USDC)!);
  return { id: `jupiter-lend:${USDC}`, protocol: 'jupiter-lend', protocolName: 'Jupiter Lend', name: 'USDC', deposit: t, receipt: null, family: 'USD',
    rate: { apy: 50, baseApy: 50, rewardApy: 0, apy30dMean: null, method: 'protocol', source: 'test', at: '' },
    measured: null, apyChange1d: null, tvlUsd: 1e9, actionable: true, url: 'https://x', risk: [] };
};

beforeEach(() => {
  state.lpCalls = 0;
  state.venues = [usdcVenue()];
  state.prices = { [WSOL]: cgPrice.solana.usd, [USDC]: cgPrice['usd-coin'].usd };
});

describe('a wallet holding a Raydium pool share', () => {
  beforeEach(() => {
    state.lamports = share.lamports;
    state.accounts = share.accounts;
    state.raydium = async () => share.raydium;
    state.wallet = [{ address: LP, symbol: 'SOL-USDC', valueUsd: 1e6 }, { address: share.asked[1], symbol: 'X', valueUsd: 5 }];
  });

  it('shows the share, counts it in the total only, and suggests nothing for it', async () => {
    const p = await buildPortfolio(share.owner);
    expect(state.lpCalls).toBe(1);
    const h = p.holdings.find((x) => x.protocol === 'raydium-lp')!;
    expect(h.id).toBe(`raydium-lp:${pool.id}`);
    const want = Number(h.lp!.a.amount) * cgPrice.solana.usd + Number(h.lp!.b.amount) * cgPrice['usd-coin'].usd;
    expect(h.usd).toBeCloseTo(want, 6);
    expect(h.earningPerYearUsd).toBeNull();
    const others = p.holdings.filter((x) => x !== h);
    expect(p.totalUsd).toBeCloseTo(want + others.reduce((s, x) => s + x.usd!, 0), 6);
    expect(p.earningPerYearUsd).toBeCloseTo(others.reduce((s, x) => s + (x.earningPerYearUsd ?? 0), 0), 9);
    expect(p.suggestions.some((s) => s.holdingId === h.id)).toBe(false);
    expect(p.suggestions.some((s) => s.holdingId === `wallet:${USDC}`)).toBe(true);
    expect(p.otherTokens).toBe(share.accounts.filter((a: { mint: string; amount: string }) => a.amount !== '0' && !regToken(a.mint)).length - 1);
    expect(p.otherUsd).toBe(5);
    expect(p.warnings).not.toContain(LP_FAILED_WARNING);
  });

  it('keeps the share with an unknown value when a price is missing', async () => {
    state.prices = { [WSOL]: cgPrice.solana.usd };
    const p = await buildPortfolio(share.owner);
    const h = p.holdings.find((x) => x.protocol === 'raydium-lp')!;
    expect(h.usd).toBeNull();
    expect(p.warnings.join(' ')).toMatch(/no price/);
  });

  it('shows no share and one warning when Raydium fails', async () => {
    state.raydium = async () => { throw new Error('HTTP 503'); };
    const p = await buildPortfolio(share.owner);
    expect(p.holdings.some((x) => x.protocol === 'raydium-lp')).toBe(false);
    expect(p.warnings.filter((w) => w === LP_FAILED_WARNING)).toHaveLength(1);
  });
});

describe('a wallet with no pool share', () => {
  const bal = cgBal.data.attributes.balances as { address: string; balance_raw: string; token_type: string }[];
  beforeEach(() => {
    state.lamports = Number(bal.find((b) => b.token_type === 'native')!.balance_raw);
    state.accounts = bal.filter((b) => b.token_type !== 'native').map((b) => ({ mint: b.address, amount: b.balance_raw }));
    state.wallet = null;
  });

  it('gives the same holdings, totals and suggestions whether or not Raydium answers', async () => {
    state.raydium = async () => ({ success: true, data: [null] });
    const a = await buildPortfolio(share.owner);
    state.raydium = async () => { throw new Error('down'); };
    const b = await buildPortfolio(share.owner);
    expect(a.holdings.map((h) => h.id).sort()).toEqual([`wallet:${WSOL}`, ...bal.filter((x) => regToken(x.address)?.isLst).map((x) => `lst:${x.address}`)].sort());
    expect(a.holdings).toEqual(b.holdings);
    expect([a.totalUsd, a.earningPerYearUsd, a.bestPerYearUsd, a.otherTokens]).toEqual([b.totalUsd, b.earningPerYearUsd, b.bestPerYearUsd, b.otherTokens]);
    expect(a.suggestions).toEqual(b.suggestions);
    expect(a.otherTokens).toBe(1);
    expect(a.warnings).toEqual(b.warnings.filter((w) => w !== LP_FAILED_WARNING));
    expect(a.warnings).not.toContain(LP_FAILED_WARNING);
  });
});
