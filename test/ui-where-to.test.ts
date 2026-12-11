// "Where to?": the list of places for one holding, the requests for the new ends, and the one line that
// says when a move changes what the user holds. Sample rows live only in tests and /lab.
import { describe, expect, it } from 'vitest';
import type { Holding, Venue } from '../src/lib/types';
import { MOCK_VENUES, MOCK_WALLET, T } from '../src/lib/client/mock';
import { MOCK_PORTFOLIO } from '../src/lib/client/mock-wallet';
import { MOCK_LP_HOLDING, MOCK_POOL, MOCK_POOL_COMPARE, MOCK_POOLS } from '../src/lib/client/mock-lp';
import { buildRequest } from '../src/lib/client/move';
import { destinationsFor, exposureLine, placeMatches, staysInKind } from '../src/lib/client/places';

const byId = new Map(MOCK_VENUES.map((v) => [v.id, v]));
const [usdcIdle, solIdle, kaminoUsdc] = MOCK_PORTFOLIO.holdings;
const venue = (id: string, apy: number, over: Partial<Venue> = {}): Venue => ({ ...MOCK_VENUES[0], id, name: `${id} venue`, rate: { ...MOCK_VENUES[0].rate, apy }, risk: [], ...over });

describe('destinationsFor', () => {
  const { places } = destinationsFor(kaminoUsdc, MOCK_VENUES, MOCK_POOLS);
  const ids = places.map((p) => p.id);

  it('leaves out compare only, a place with a danger flag and where the holding already is', () => {
    expect(ids).not.toContain('kamino-lend:sample-usdc-reserve');
    expect(ids).not.toContain('watch:sample-pool');
    // USDS on Jupiter Lend carries a danger flag: still left out, with no line saying so.
    expect(MOCK_VENUES.find((v) => v.id === `jupiter-lend:${T.USDS.mint}`)!.risk.some((f) => f.level === 'danger')).toBe(true);
    expect(ids).not.toContain(`jupiter-lend:${T.USDS.mint}`);
  });

  it('keeps every lending venue, staking coin and movable pool of any kind, highest rate first', () => {
    expect(ids).toContain(`lst:${T.JitoSOL.mint}`);
    expect(ids).toContain(`kamino-lend:sample-cbbtc`);
    expect(ids).toContain(`lp:${MOCK_POOL.address}`);
    expect(ids).not.toContain(`lp:${MOCK_POOL_COMPARE.address}`);
    // "Your wallet" leads for a coin in lending; every place after it is highest rate first.
    expect(places[0]).toMatchObject({ id: 'wallet', name: 'Your wallet', cat: 'wallet', rate: null, tag: 'take out as USDC' });
    const rest = places.slice(1);
    const rates = rest.map((p) => p.rate as number);
    expect(rates).toEqual([...rates].sort((a, b) => b - a));
    expect(rest[0].id).toBe(`lp:${MOCK_POOL.address}`);
    expect(rest[0].rate).toBeCloseTo(24.46, 2);
  });

  it('puts unknown rates last and never as zero', () => {
    const unknown = venue('u', 0, { rateUnknown: true, name: 'A unknown' });
    const list = destinationsFor(kaminoUsdc, [unknown, venue('a', 1), venue('b', 9)], []).places;
    expect(list.map((p) => p.id)).toEqual(['wallet', 'b', 'a', 'u']);
    expect(list[3].rate).toBeNull();
  });

  it('tags a different coin: swaps to a coin, becomes two coins for a pool, nothing for the same coin', () => {
    const tag = (id: string) => places.find((p) => p.id === id)?.tag;
    expect(tag(`lst:${T.JitoSOL.mint}`)).toBe('swaps to JitoSOL');
    expect(tag(`lp:${MOCK_POOL.address}`)).toBe('becomes SOL and USDC');
    expect(tag(MOCK_VENUES[0].id)).toBeNull();
    expect(places.find((p) => p.id === `lp:${MOCK_POOL.address}`)?.rateKind).toBe('fee');
  });

  it('leaves out the staking coin already in the wallet', () => {
    const jito: Holding = { ...solIdle, id: `lst:${T.JitoSOL.mint}`, protocol: 'lst', venueId: null, token: T.JitoSOL };
    expect(destinationsFor(jito, MOCK_VENUES, []).places.map((p) => p.id)).not.toContain(`lst:${T.JitoSOL.mint}`);
  });

  it('gives a pool share "Take both coins out" first and offers it no pool, its own or another', () => {
    const lp = destinationsFor(MOCK_LP_HOLDING, MOCK_VENUES, MOCK_POOLS).places;
    expect(lp[0]).toMatchObject({ id: 'both', name: 'Take both coins out', tag: null, rate: null });
    expect(lp.map((p) => p.id)).not.toContain(`lp:${MOCK_POOL.address}`);
    // One pool straight into another is not built, so such a row could only end in a refusal.
    const other = { ...MOCK_POOL, address: `${MOCK_POOL.address.slice(0, -1)}9` };
    const withOther = destinationsFor(MOCK_LP_HOLDING, MOCK_VENUES, [...MOCK_POOLS, other]).places;
    expect(withOther.filter((p) => p.cat === 'lp')).toEqual([]);
    expect(withOther.length).toBeGreaterThan(1);
    // Any other holding still sees that pool.
    expect(destinationsFor(usdcIdle, MOCK_VENUES, [...MOCK_POOLS, other]).places.map((p) => p.id)).toContain(`lp:${other.address}`);
    expect(destinationsFor(usdcIdle, MOCK_VENUES, MOCK_POOLS).places.map((p) => p.id)).not.toContain('both');
  });

  it('offers "Your wallet" to a coin in lending and to a staking coin, never to a plain wallet coin or a pool share', () => {
    const jito: Holding = { ...solIdle, id: `lst:${T.JitoSOL.mint}`, protocol: 'lst', venueId: `lst:${T.JitoSOL.mint}`, token: T.JitoSOL };
    const back = destinationsFor(jito, MOCK_VENUES, []).places[0];
    expect(back).toMatchObject({ id: 'wallet', to: { kind: 'wallet' }, tag: 'swaps to SOL', logos: [{ symbol: 'SOL' }] });
    expect(exposureLine(jito, { kind: 'wallet' })).toBe('You will hold SOL instead of JitoSOL. It earns nothing in your wallet.');
    expect(exposureLine(kaminoUsdc, { kind: 'wallet' })).toBe('It earns nothing in your wallet.');
    expect(staysInKind(kaminoUsdc, { kind: 'wallet' })).toBe(false);
    for (const h of [usdcIdle, solIdle, MOCK_LP_HOLDING]) {
      expect(destinationsFor(h, MOCK_VENUES, MOCK_POOLS).places.map((p) => p.id)).not.toContain('wallet');
    }
    // The request: the plain coin in the wallet. A staking coin goes back to SOL.
    expect(buildRequest(MOCK_WALLET, kaminoUsdc, { kind: 'wallet' }, byId).to).toEqual({ protocol: 'wallet', mint: T.USDC.mint, decimals: 6, symbol: 'USDC' });
    expect(buildRequest(MOCK_WALLET, jito, { kind: 'wallet' }, byId).to).toMatchObject({ protocol: 'wallet', symbol: 'SOL' });
    expect(() => buildRequest(MOCK_WALLET, usdcIdle, { kind: 'wallet' }, byId)).toThrow(/already in your wallet/);
  });

  it('search matches the name, the coins, the category and the tag', () => {
    const pool = places.find((p) => p.cat === 'lp')!;
    expect(placeMatches(pool, 'sol/usdc', 'Liquidity pool')).toBe(true);
    expect(placeMatches(pool, 'raydium pool', 'Liquidity pool')).toBe(true);
    expect(placeMatches(pool, 'kamino', 'Liquidity pool')).toBe(false);
  });
});

describe('buildRequest for the new ends', () => {
  it('into a pool: the pool LP coin', () => {
    const r = buildRequest(MOCK_WALLET, kaminoUsdc, { kind: 'pool', pool: MOCK_POOL }, byId);
    expect(r.to).toEqual({ protocol: 'raydium-lp', mint: MOCK_POOL.move!.lpMint, decimals: 9, symbol: 'SOL/USDC LP', pool: MOCK_POOL.address });
    expect(r.from).toMatchObject({ protocol: 'kamino-lend', mint: T.USDC.mint });
    expect(r.exitBoth).toBeUndefined();
  });
  it('a pool without move is refused in a plain sentence', () => {
    expect(() => buildRequest(MOCK_WALLET, kaminoUsdc, { kind: 'pool', pool: MOCK_POOL_COMPARE }, byId)).toThrow(/cannot move coins into the SOL\/USDC pool/);
  });
  it('out of a pool share, to a venue', () => {
    const r = buildRequest(MOCK_WALLET, MOCK_LP_HOLDING, { kind: 'venue', venue: MOCK_VENUES[0] }, byId);
    expect(r.from).toEqual({ protocol: 'raydium-lp', mint: MOCK_LP_HOLDING.token.mint, decimals: 9, symbol: 'SOL/USDC LP', pool: MOCK_POOL.address });
    expect(r.to).toMatchObject({ protocol: 'jupiter-lend', mint: T.USDC.mint });
  });
  it('take both coins out: exitBoth, to the wallet leg of coin a with registry decimals', () => {
    const r = buildRequest(MOCK_WALLET, MOCK_LP_HOLDING, { kind: 'both' }, byId);
    expect(r.exitBoth).toBe(true);
    expect(r.to).toEqual({ protocol: 'wallet', mint: T.SOL.mint, decimals: 9, symbol: 'SOL' });
  });
  it('a venue still builds the same request as before', () => {
    const v = MOCK_VENUES[2];
    expect(buildRequest(MOCK_WALLET, kaminoUsdc, v, byId)).toEqual(buildRequest(MOCK_WALLET, kaminoUsdc, { kind: 'venue', venue: v }, byId));
  });
});

describe('exposureLine', () => {
  it('another kind of coin says what its value follows', () => {
    expect(exposureLine(kaminoUsdc, { kind: 'venue', venue: MOCK_VENUES[3] })).toBe('You will hold JitoSOL instead of USDC. Its value moves with the SOL price.');
    expect(exposureLine(solIdle, { kind: 'venue', venue: MOCK_VENUES[0] })).toBe('You will hold USDC instead of SOL. Its value follows the US dollar.');
    expect(exposureLine(usdcIdle, { kind: 'venue', venue: MOCK_VENUES[6] })).toBe('You will hold cbBTC instead of USDC. Its value moves with its own price.');
  });
  it('into a pool names the pool and both risks', () => {
    expect(exposureLine(kaminoUsdc, { kind: 'pool', pool: MOCK_POOL })).toBe(
      'You will hold a share of the SOL/USDC pool on Raydium, half of each to start. If their prices move apart you can end with less than holding them. Fees are not guaranteed.',
    );
  });
  it('the same kind of coin has no line, and only then is payback shown', () => {
    expect(exposureLine(kaminoUsdc, { kind: 'venue', venue: MOCK_VENUES[0] })).toBeNull();
    expect(exposureLine(kaminoUsdc, { kind: 'venue', venue: MOCK_VENUES[2] })).toBeNull();
    expect(staysInKind(kaminoUsdc, { kind: 'venue', venue: MOCK_VENUES[2] })).toBe(true);
    expect(staysInKind(kaminoUsdc, { kind: 'venue', venue: MOCK_VENUES[3] })).toBe(false);
    expect(staysInKind(kaminoUsdc, { kind: 'pool', pool: MOCK_POOL })).toBe(false);
    expect(staysInKind(MOCK_LP_HOLDING, { kind: 'venue', venue: MOCK_VENUES[0] })).toBe(false);
  });
  it('out of a pool share', () => {
    expect(exposureLine(MOCK_LP_HOLDING, { kind: 'venue', venue: MOCK_VENUES[0] })).toBe('You will hold USDC instead of your SOL/USDC pool share. Its value follows the US dollar.');
    expect(exposureLine(MOCK_LP_HOLDING, { kind: 'both' })).toBe('You will hold SOL and USDC instead of your SOL/USDC pool share.');
  });
});
