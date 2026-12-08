// CoinGecko wallet balances: parsing, the value of coins yield0r does not track, and failure.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cgWalletBalances, NATIVE_SOL_ADDRESS, parseWalletBalances, type CgBalance } from '../src/lib/server/coingecko';
import { otherUsdFrom } from '../src/lib/server/portfolio';
import { regToken, WSOL } from '../src/lib/server/prices';

const body = JSON.parse(readFileSync(new URL('./fixtures/cg-wallet-balances.json', import.meta.url), 'utf8'));
const balances = parseWalletBalances(body);

describe('parseWalletBalances', () => {
  it('reads every balance with its mint and USD value', () => {
    expect(balances.length).toBe(body.data.attributes.balances.length);
    expect(balances.some((b) => b.address === NATIVE_SOL_ADDRESS)).toBe(true);
    for (const b of balances) expect(b.valueUsd === null || Number.isFinite(b.valueUsd)).toBe(true);
  });

  it('keeps a missing or unreadable value as null, never 0', () => {
    const got = parseWalletBalances({ data: { attributes: { balances: [
      { address: 'a', symbol: 'A', value_usd: null }, { address: 'b', symbol: 'B', value_usd: 'n/a' }, { address: 'c', symbol: 'C' },
    ] } } });
    expect(got.map((b) => b.valueUsd)).toEqual([null, null, null]);
  });
});

describe('otherUsdFrom', () => {
  it('leaves out registry coins and SOL, and sums the rest', () => {
    const tracked = balances.filter((b) => regToken(b.address) || b.address === NATIVE_SOL_ADDRESS);
    const rest = balances.filter((b) => !regToken(b.address) && b.address !== NATIVE_SOL_ADDRESS);
    expect(tracked.length).toBeGreaterThan(0);
    expect(rest.length).toBeGreaterThan(0);
    const want = rest.reduce((s, b) => s + (b.valueUsd ?? 0), 0);
    expect(otherUsdFrom(balances)).toBeCloseTo(want, 12);
    // The fixture's largest balance is a registry coin worth millions; it must not be counted.
    expect(otherUsdFrom(balances)!).toBeLessThan(1);
  });

  it('leaves out wrapped SOL too', () => {
    const b: CgBalance[] = [{ address: WSOL, symbol: 'SOL', valueUsd: 100 }, { address: 'x', symbol: 'X', valueUsd: 2.5 }];
    expect(otherUsdFrom(b)).toBe(2.5);
  });

  it('skips values that are null', () => {
    const b: CgBalance[] = [{ address: 'x', symbol: 'X', valueUsd: null }, { address: 'y', symbol: 'Y', valueUsd: 4 }];
    expect(otherUsdFrom(b)).toBe(4);
    expect(otherUsdFrom([{ address: 'x', symbol: 'X', valueUsd: null }])).toBe(0);
  });

  it('is null when the balances are not known', () => {
    expect(otherUsdFrom(null)).toBeNull();
    expect(otherUsdFrom(undefined)).toBeNull();
  });
});

describe('cgWalletBalances', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    vi.restoreAllMocks();
  });

  it('is null without a key, and makes no call', async () => {
    delete process.env.COINGECKO_API_KEY;
    const spy = vi.spyOn(globalThis, 'fetch');
    expect(await cgWalletBalances('2YvGxpmNZUQrmD5FirWusXF4V1bXFztMszQBN7siFxth')).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('is null with a Demo key, which cannot read wallet balances', async () => {
    process.env.COINGECKO_API_KEY = 'test-key';
    process.env.COINGECKO_PLAN = 'demo';
    const spy = vi.spyOn(globalThis, 'fetch');
    expect(await cgWalletBalances('2YvGxpmNZUQrmD5FirWusXF4V1bXFztMszQBN7siFxth')).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('is null when the call fails', async () => {
    process.env.COINGECKO_API_KEY = 'test-key';
    process.env.COINGECKO_PLAN = 'pro';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"error":"nope"}', { status: 403 }));
    expect(await cgWalletBalances('2YvGxpmNZUQrmD5FirWusXF4V1bXFztMszQBN7siFxth')).toBeNull();
  });

  it('parses the answer with a Pro key, from the Pro wallet balances path', async () => {
    process.env.COINGECKO_API_KEY = 'test-key';
    process.env.COINGECKO_PLAN = 'pro';
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));
    const got = await cgWalletBalances('2YvGxpmNZUQrmD5FirWusXF4V1bXFztMszQBN7siFxth');
    expect(got).toEqual(balances);
    expect(String(spy.mock.calls[0][0])).toBe('https://pro-api.coingecko.com/api/v3/onchain/wallets/2YvGxpmNZUQrmD5FirWusXF4V1bXFztMszQBN7siFxth/balances?networks=solana');
  });
});
