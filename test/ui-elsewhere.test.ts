// Round 13 (10 Dec 2026): a row of All rates yield0r cannot maxx into links to where the user can do it,
// with a tooltip that says they must do it on that site. One rule per kind of row, all in elsewhere.ts.
// Addresses here come from /api/lps on 10 Dec 2026 or from the registry; none is typed from memory.
import { describe, expect, it } from 'vitest';
import type { Venue } from '../src/lib/types';
import type { LpPool } from '../src/lib/lp-types';
import { MOCK_VENUES, T } from '../src/lib/client/mock';
import { MOCK_POOL, MOCK_POOL_COMPARE } from '../src/lib/client/mock-lp';
import { elsewhere, JUPITER_UNNAMED, jupiterSwap, poolPage, WSOL } from '../src/lib/client/elsewhere';
import registry from '../src/lib/registry.json';
import { ELSEWHERE_TIP } from '../src/lib/client/tips';
import { lpRow, venueRow } from '../src/components/rates/rows';
import { LLAMA_APP_URLS, llamaAppUrl, llamaPoolUrl } from '../src/lib/server/llama';

const ORCA = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';
const RAY_CLMM = '3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv';
const DLMM = '5rCf1DM8LjKTw4YqhnoLcngyZYeNnQqztScTogYHAS6';
const CAKE = 'DJNtGuBGEQiUCWE8F981M2C3ZghZt2XLD8f2sQdZ6rsZ';
const ORCA_OLD = '9EQMEzJdE2LDAY1hw1RytpufdwAXzatYfQ3M2UuT9b88';
const BYREAL = '87pbGHxigtjdMovzkAAFEe8XFVTETjDomoEFfpSFd2yD';
const PUMP = 'Gf7sXMoP8iRw4iiXmJ1nq4vxcRycbGXy5RL8a8LnTd3v';
const REGISTRY_TOKENS = registry.tokens as { mint: string; symbol: string }[];
const gecko = (a: string) => `https://www.geckoterminal.com/solana/pools/${a}`;
const pool = (dex: string, kind: LpPool['kind'], address: string, over: Partial<LpPool> = {}): LpPool =>
  ({ ...MOCK_POOL_COMPARE, dex, kind, address, sourceUrl: gecko(address), move: undefined, ...over });
const go = (p: LpPool) => elsewhere(lpRow(p));

describe('a pool links to its own page on the exchange', () => {
  it('Orca, Raydium CLMM, Meteora DLMM and other, PancakeSwap v3', () => {
    expect(go(pool('Orca', 'concentrated', ORCA))).toEqual({ label: 'Go to Orca', url: `https://www.orca.so/pools/${ORCA}`, tip: ELSEWHERE_TIP.pool('Orca') });
    expect(go(pool('Raydium CLMM', 'concentrated', RAY_CLMM))).toEqual({ label: 'Go to Raydium', url: `https://raydium.io/clmm/create-position/?pool_id=${RAY_CLMM}`, tip: ELSEWHERE_TIP.pool('Raydium') });
    expect(go(pool('Meteora', 'concentrated', DLMM))).toEqual({ label: 'Go to Meteora', url: `https://app.meteora.ag/dlmm/${DLMM}`, tip: ELSEWHERE_TIP.pool('Meteora') });
    expect(go(pool('Meteora', 'other', DLMM))).toEqual({ label: 'Go to Meteora', url: `https://app.meteora.ag/pools/${DLMM}`, tip: ELSEWHERE_TIP.pool('Meteora') });
    expect(go(pool('PancakeSwap v3', 'concentrated', CAKE))).toEqual({ label: 'Go to PancakeSwap', url: `https://pancakeswap.finance/liquidity/pool/sol/${CAKE}`, tip: ELSEWHERE_TIP.pool('PancakeSwap') });
  });
  it('the tooltip sentences read as the brief set them', () => {
    expect(ELSEWHERE_TIP.pool('Orca')).toBe("yield0r can't maxx into this pool yet. You'll need to add to it on Orca's own site.");
    expect(ELSEWHERE_TIP.venue('Hylo')).toBe("yield0r can't maxx into this one yet. You'll need to deposit on Hylo's own site.");
    expect(ELSEWHERE_TIP.coin('PSOL')).toBe("yield0r can't maxx into PSOL yet. You can swap SOL for it on Jupiter.");
    expect(ELSEWHERE_TIP.gecko('Byreal')).toBe("yield0r can't maxx into this pool yet. This opens the pool on GeckoTerminal; you'll need to add to it on Byreal's own site.");
  });
});

describe('a pool with no checked page of its own falls back to GeckoTerminal', () => {
  it('Orca other, Byreal, PumpSwap and an unknown dex', () => {
    for (const [dex, a] of [['Orca', ORCA_OLD], ['Byreal', BYREAL], ['PumpSwap', PUMP], ['Saros DLMM', ORCA]] as const) {
      const kind = dex === 'Saros DLMM' ? 'concentrated' : 'other';
      expect(go(pool(dex, kind, a)), dex).toEqual({ label: 'Go to GeckoTerminal', url: gecko(a), tip: ELSEWHERE_TIP.gecko(dex) });
    }
  });
  it('no link when the source link is missing, unsafe or not GeckoTerminal; never a broken one', () => {
    const odd = ['', 'http://www.geckoterminal.com/solana/pools/x', 'javascript:alert(1)', 'not a url', 'https://evil.example/pools/x',
      gecko(ORCA), `${gecko(BYREAL)}?x=1`, `https://www.geckoterminal.com/eth/pools/${BYREAL}`];
    for (const sourceUrl of odd) {
      expect(go(pool('Byreal', 'other', BYREAL, { sourceUrl })), sourceUrl).toBeNull();
    }
  });
  it('an address that is not base58 is never put in a URL', () => {
    expect(poolPage({ dex: 'Orca', kind: 'concentrated', address: 'sample-orca-whirlpool' })).toBeNull();
    expect(poolPage({ dex: 'Orca', kind: 'concentrated', address: `${ORCA}/../x` })).toBeNull();
    expect(go(pool('Orca', 'concentrated', 'sample-bad', { sourceUrl: '' }))).toBeNull();
  });
});

describe('a row yield0r can maxx into gets no link', () => {
  it('a pool that carries move, and a movable venue', () => {
    expect(go({ ...MOCK_POOL })).toBeNull();
    for (const v of MOCK_VENUES.filter((x) => x.actionable && x.protocol !== 'watch')) expect(elsewhere(venueRow(v)), v.id).toBeNull();
  });
});

describe('a venue links to its app; a staking coin to a Jupiter swap from SOL', () => {
  const lst = MOCK_VENUES.find((v) => v.protocol === 'lst')!;
  const coin = (receipt: Venue['receipt'], url = 'https://hylo.so', protocolName = 'Hylo'): Venue => ({ ...lst, id: 'lst:x', protocolName, receipt, url, actionable: false });
  it('swaps SOL for the coin by its mint, with the coin sentence', () => {
    const v = coin({ ...T.JitoSOL, symbol: 'PSOL', mint: T.mSOL.mint });
    expect(elsewhere(venueRow(v))).toEqual({ label: 'Go to Jupiter', url: `https://jup.ag/swap?sell=${WSOL}&buy=${T.mSOL.mint}`, tip: ELSEWHERE_TIP.coin('PSOL') });
    expect(WSOL).toBe(T.SOL.mint);
  });
  it('a coin Jupiter did not name, or a mint that is not an address, falls back to the issuer site', () => {
    expect(jupiterSwap('sample-mint')).toBeNull();
    const mx = REGISTRY_TOKENS.find((t) => t.symbol === 'MXSOL')!;
    expect([...JUPITER_UNNAMED]).toEqual([mx.mint]);
    expect(jupiterSwap(mx.mint)).toBeNull();
    const mexc = coin({ ...T.JitoSOL, symbol: 'MXSOL', mint: mx.mint }, 'https://www.mexc.com/staking/sol', 'Mexc');
    expect(elsewhere(venueRow(mexc))).toEqual({ label: 'Go to Mexc', url: 'https://www.mexc.com/staking/sol', tip: ELSEWHERE_TIP.venue('Mexc') });
    const v = coin({ ...T.JitoSOL, mint: 'sample-mint' });
    expect(elsewhere(venueRow(v))).toEqual({ label: 'Go to Hylo', url: 'https://hylo.so/', tip: ELSEWHERE_TIP.venue('Hylo') });
  });
  it('a watch row goes to the protocol app; DefiLlama only when the slug is not listed', () => {
    const watch = MOCK_VENUES.find((v) => v.protocol === 'watch')!;
    const kamino = { ...watch, protocolName: 'Kamino Lend', url: llamaAppUrl({ project: 'kamino-lend', pool: 'p' }) };
    expect(elsewhere(venueRow(kamino))).toEqual({ label: 'Go to Kamino Lend', url: 'https://kamino.com/', tip: ELSEWHERE_TIP.venue('Kamino Lend') });
    const other = { ...watch, protocolName: 'Phase Delegation', url: llamaAppUrl({ project: 'phase-delegation', pool: 'a4bb' }) };
    expect(other.url).toBe(llamaPoolUrl('a4bb'));
    expect(elsewhere(venueRow(other))).toEqual({ label: 'Go to DefiLlama', url: 'https://defillama.com/yields/pool/a4bb', tip: ELSEWHERE_TIP.llama('Phase Delegation') });
  });
  it('the app map holds exactly the five checked apps, none with a referral code', () => {
    expect(LLAMA_APP_URLS).toEqual({
      'kamino-lend': 'https://kamino.com/', 'jupiter-lend': 'https://jup.ag/lend/earn', 'onre': 'https://app.onre.finance',
      'stkesol-by-sol-strategies': 'https://app.solstrategies.io', 'jagpool-staked-sol': 'https://www.jagpool.xyz/',
    });
    for (const u of Object.values(LLAMA_APP_URLS)) expect(u).not.toMatch(/ref|\?/i);
    expect(llamaAppUrl({ project: 'toString', pool: 'z' })).toBe(llamaPoolUrl('z'));
  });
  it('an unsafe venue url gives no link', () => {
    const watch = MOCK_VENUES.find((v) => v.protocol === 'watch')!;
    expect(elsewhere(venueRow({ ...watch, url: 'http://kamino.com' }))).toBeNull();
    expect(elsewhere(venueRow({ ...watch, url: '' }))).toBeNull();
  });
});
