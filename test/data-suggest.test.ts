import { describe, expect, it } from 'vitest';
import { addressError, amountToRaw, rawToAmount } from '../src/lib/server/portfolio';
import { regToken, tokenInfo } from '../src/lib/server/prices';
import { noSuggestionReason, suggestFor } from '../src/lib/server/suggest';
import type { Holding, RiskFlag, Venue } from '../src/lib/types';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDS = 'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA';
const WSOL = 'So11111111111111111111111111111111111111112';
const JITO = 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn';
const CBBTC = 'cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij';
const XBTC = 'CtzPWv73Sn1dMGVU3ZtLv9yWSyUAanBni19YWDaznnkn';
const tok = (m: string) => tokenInfo(regToken(m)!);

function venue(id: string, protocol: Venue['protocol'], mint: string, apy: number, extra: Partial<Venue> = {}): Venue {
  const t = tok(mint);
  return {
    id, protocol, protocolName: protocol === 'jupiter-lend' ? 'Jupiter Lend' : protocol === 'kamino-lend' ? 'Kamino Lend' : 'X',
    name: id, deposit: t, receipt: null, family: t.family,
    rate: { apy, baseApy: apy, rewardApy: 0, apy30dMean: null, method: 'protocol', source: 'T', at: '' },
    measured: null, apyChange1d: null, tvlUsd: 1e8, actionable: true, url: 'https://x', risk: [], ...extra,
  };
}
function holding(mint: string, apy: number, usd: number | null, venueId: string | null = null, protocol: Holding['protocol'] = 'wallet'): Holding {
  return { id: `${protocol}:${mint}`, protocol, venueId, token: tok(mint), amount: '1', amountRaw: '1', priceUsd: 1, usd, priceSource: 'CoinGecko', currentApy: apy, earningPerYearUsd: null };
}
const danger: RiskFlag = { code: 'small-pool', level: 'danger', text: 'Only $500,000 is deposited here.', value: 5e5, source: 'T' };

describe('suggestFor', () => {
  const venues: Venue[] = [
    venue('jupiter-lend:USDC', 'jupiter-lend', USDC, 3.97),
    venue('kamino-lend:usdc', 'kamino-lend', USDC, 4.18),
    venue('jupiter-lend:USDS', 'jupiter-lend', USDS, 6.98),
    venue('kamino-lend:danger', 'kamino-lend', USDC, 12, { risk: [danger] }),
    venue('watch:x', 'watch', USDC, 11, { actionable: false }),
    venue('kamino-lend:sol', 'kamino-lend', WSOL, 3.3),
    venue('lst:jito', 'lst', WSOL, 5.0, { receipt: tok(JITO), family: 'SOL' }),
    venue('kamino-lend:xbtc', 'kamino-lend', XBTC, 2),
  ];

  it('best three of the same family, best first, no danger, no watch', () => {
    const s = suggestFor(holding(USDC, 0, 1000), venues);
    expect(s.map((x) => x.venueId)).toEqual(['jupiter-lend:USDS', 'kamino-lend:usdc', 'jupiter-lend:USDC']);
    expect(s[0].apyGain).toBeCloseTo(6.98, 6);
    expect(s[0].extraPerYearUsd).toBeCloseTo(69.8, 6);
    expect(s[0].sameAsset).toBe(false);
    expect(s[0].note).toMatch(/USDS/);
    expect(s[0].note).toMatch(/different issuer/);
    expect(s[1].sameAsset).toBe(true);
    expect(s[1].note).toMatch(/no change of coin/);
  });

  it('needs at least 0.1 points and skips the venue it is already in', () => {
    const s = suggestFor(holding(USDC, 4.1, 1000, 'kamino-lend:usdc', 'kamino-lend'), venues);
    expect(s.map((x) => x.venueId)).toEqual(['jupiter-lend:USDS']);
    expect(suggestFor(holding(USDC, 6.9, 1000), venues)).toEqual([]);
    expect(suggestFor(holding(USDC, 6.88, 1000), venues)).toHaveLength(1);
  });

  it('SOL moves among SOL and staking coins and names the new coin', () => {
    const s = suggestFor(holding(WSOL, 0, 500), venues);
    expect(s.map((x) => x.venueId)).toEqual(['lst:jito', 'kamino-lend:sol']);
    expect(s[0].note).toMatch(/JitoSOL/);
  });

  it('OTHER moves only to the very same coin', () => {
    expect(suggestFor(holding(CBBTC, 0, 500), venues)).toEqual([]);
    expect(suggestFor(holding(XBTC, 0, 500), venues).map((x) => x.venueId)).toEqual(['kamino-lend:xbtc']);
    expect(noSuggestionReason(holding(CBBTC, 0, 500), venues)).toMatch(/no venue/);
  });

  it('never suggests a venue whose rate could not be measured', () => {
    const withUnknown = [...venues, venue('lst:unmeasured', 'lst', WSOL, 0, { receipt: tok(JITO), family: 'SOL', rateUnknown: true })];
    expect(suggestFor(holding(WSOL, 0, 500), withUnknown).map((x) => x.venueId)).not.toContain('lst:unmeasured');
    const high = [venue('lst:unmeasured', 'lst', WSOL, 99, { receipt: tok(JITO), family: 'SOL', rateUnknown: true })];
    expect(suggestFor(holding(WSOL, 0, 500), high)).toEqual([]);
    expect(noSuggestionReason(holding(WSOL, 0, 500), high)).toMatch(/no venue/);
  });

  it('offers lending a staking coin only when that adds 0.1 points over just holding it', () => {
    const stake = venue('lst:jito', 'lst', WSOL, 5.0, { receipt: tok(JITO), family: 'SOL' });
    const lendFlat = venue('kamino-lend:jito', 'kamino-lend', JITO, 5.0004);
    const lendMore = venue('kamino-lend:jito', 'kamino-lend', JITO, 5.2);
    expect(suggestFor(holding(WSOL, 0, 500), [stake, lendFlat]).map((x) => x.venueId)).toEqual(['lst:jito']);
    expect(suggestFor(holding(WSOL, 0, 500), [stake, lendMore]).map((x) => x.venueId)).toEqual(['kamino-lend:jito', 'lst:jito']);
  });

  it('unknown value gives unknown extra earnings', () => {
    expect(suggestFor(holding(USDC, 0, null), venues)[0].extraPerYearUsd).toBeNull();
  });
});

describe('amounts and addresses', () => {
  it('converts between whole coins and the smallest unit', () => {
    expect(rawToAmount(BigInt('1250500000'), 6)).toBe('1250.5');
    expect(rawToAmount(BigInt(5), 9)).toBe('0.000000005');
    expect(rawToAmount(BigInt(0), 6)).toBe('0');
    expect(amountToRaw('1250.5', 6)).toBe(BigInt('1250500000'));
    expect(amountToRaw('0.92222091991509290717', 8)).toBe(BigInt('92222091'));
  });

  it('rejects bad addresses in plain words', () => {
    expect(addressError(null)).toMatch(/Add a Solana wallet address/);
    expect(addressError('hello')).toMatch(/is not a Solana wallet address/);
    expect(addressError(WSOL)).toBeNull();
  });
});
