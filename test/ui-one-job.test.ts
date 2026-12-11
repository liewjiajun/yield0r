// Each screen does one job: the plan says each thing once, "Where to?" puts like for like first, a holding has
// one main button, Top yields rows lead straight to a plan, and less sits above the yields. Rules are tested
// over many generated inputs, not a few examples.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Holding, Venue } from '../src/lib/types';
import { MOCK_VENUES, T } from '../src/lib/client/mock';
import { MOCK_PORTFOLIO } from '../src/lib/client/mock-wallet';
import { MOCK_LP_HOLDING, MOCK_POOL, MOCK_POOL_COMPARE, MOCK_POOLS } from '../src/lib/client/mock-lp';
import { destinationsFor, firstPlaces, groupPlaces, groupSize, moversFor, staysInKind, type Place } from '../src/lib/client/places';
import { LAB_STATES } from '../src/components/lab/labStates';
import { MoveDialog, practiceLine } from '../src/components/move/MoveDialog';
import { MoveWhat } from '../src/components/move/MoveWhat';
import { WhereTo } from '../src/components/move/WhereTo';
import { moveTitle } from '../src/components/move/words';
import { gainWords } from '../src/components/wallet/Suggestions';
import { isSmallNote, smallNote, walletStatus } from '../src/components/wallet/view';

const text = (html: string) => html.replace(/<span[^>]*role="tooltip"[^>]*>[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([.,])/g, '$1');
const lab = (id: string) => LAB_STATES.find((x) => x.id === id)!;
const [usdcIdle, solIdle, kaminoUsdc] = MOCK_PORTFOLIO.holdings;

/** A small seeded random, so the generated cases are the same on every run. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** Venues with random rates, some unknown, some not movable, of random coins. */
function randomVenues(r: () => number, n: number): Venue[] {
  const coins = [T.USDC, T.USDS, T.USDT, T.SOL, T.JitoSOL, T.mSOL, T.cbBTC];
  return Array.from({ length: n }, (_, i) => {
    const c = coins[Math.floor(r() * coins.length)];
    const lst = c.family === 'SOL' && c.symbol !== 'SOL' && r() < 0.6;
    const unknown = r() < 0.2;
    return {
      ...MOCK_VENUES[0],
      id: `v${i}`,
      name: `${c.symbol} place ${i}`,
      protocol: lst ? 'lst' : 'jupiter-lend',
      deposit: lst ? T.SOL : c,
      receipt: lst ? c : MOCK_VENUES[0].receipt,
      family: c.family,
      rate: { ...MOCK_VENUES[0].rate, apy: unknown ? 0 : Math.round(r() * 1500) / 100 },
      rateUnknown: unknown,
      actionable: r() < 0.85,
      risk: [],
    } as Venue;
  });
}

describe('the plan dialog says each thing once', () => {
  it('titles name the coin and the place, with no rates and no practice words', () => {
    expect(moveTitle(lab('practice').move!.ctx)).toBe('Maxx USDC to USDS on Jupiter Lend');
    expect(moveTitle(lab('plan1').move!.ctx)).toBe('Maxx USDC to Jupiter Lend');
    expect(moveTitle(lab('pool-exit-plan').move!.ctx)).toBe('Maxx your SOL/USDC pool share to USDC on Jupiter Lend');
    expect(moveTitle(lab('pool-both-plan').move!.ctx)).toBe('Take both coins out of the SOL/USDC pool');
    for (const s of LAB_STATES) {
      if (!s.move) continue;
      const t = moveTitle(s.move.ctx);
      expect(t, s.id).not.toMatch(/%|Practice/);
    }
  });
  it('a practice run says so once, above the rates, and the closing note is gone', () => {
    const s = lab('practice');
    const t = text(renderToStaticMarkup(createElement(MoveDialog, { ctx: s.move!.ctx, phase: s.move!.phase, onApprove: () => undefined, onClose: () => undefined, inline: true })));
    expect(t.match(/Practice run/g)?.length).toBe(1);
    expect(t).toContain('Practice run. A pasted address cannot sign. Connect the wallet to maxx it.');
    expect(t.indexOf('Practice run.')).toBeLessThan(t.indexOf('earns'));
    expect(t).not.toContain('This is where the practice run ends');
    expect(practiceLine(false)).toBe('Practice run. This wallet cannot sign several transactions in one approval, which yield0r needs.');
  });
});

describe('Where to? puts like for like first', () => {
  const holdings: Holding[] = [usdcIdle, solIdle, kaminoUsdc, MOCK_LP_HOLDING];
  it('over many random lists: groups split by staysInKind, each highest first with unknowns last, never as 0', () => {
    const r = rng(7);
    for (let k = 0; k < 200; k++) {
      const h = holdings[k % holdings.length];
      const { places } = destinationsFor(h, randomVenues(r, 3 + Math.floor(r() * 14)), r() < 0.5 ? MOCK_POOLS : []);
      const g = groupPlaces(h, places);
      expect(groupSize(g)).toBe(places.length);
      for (const p of g.same) expect(staysInKind(h, p.to)).toBe(true);
      for (const p of g.change) expect(staysInKind(h, p.to)).toBe(false);
      // Lead: "Take both coins out" for a pool share, "Your wallet" for a coin in lending or a staking coin.
      expect(g.lead.every((p) => p.to.kind === (h.lp ? 'both' : 'wallet'))).toBe(true);
      expect(g.lead.length).toBe(h.lp || h.protocol === 'kamino-lend' || h.protocol === 'jupiter-lend' || h.protocol === 'lst' ? 1 : 0);
      for (const list of [g.same, g.change]) {
        const rates = list.map((p) => p.rate);
        const firstNull = rates.indexOf(null);
        if (firstNull >= 0) expect(rates.slice(firstNull).every((x) => x === null)).toBe(true);
        const known = rates.filter((x): x is number => x !== null);
        expect(known).toEqual([...known].sort((a, b) => b - a));
      }
      const first = firstPlaces(g, 8);
      expect(groupSize(first)).toBe(Math.min(8, places.length));
      const flat = (x: typeof g): Place[] => [...x.lead, ...x.same, ...x.change];
      expect(flat(first)).toEqual(flat(g).slice(0, 8));
    }
  });
  it('a group with no rows has no heading; a pool share leads with Take both coins out', () => {
    const lp = text(renderToStaticMarkup(createElement(WhereTo, { holding: MOCK_LP_HOLDING, venues: MOCK_VENUES, pools: MOCK_POOLS, onPick: () => undefined, onClose: () => undefined, inline: true })));
    expect(lp).not.toContain('Same kind of coin');
    expect(lp.indexOf('Take both coins out')).toBeLessThan(lp.indexOf('Changes what you hold'));
    const onlySame = text(renderToStaticMarkup(createElement(WhereTo, { holding: kaminoUsdc, venues: [MOCK_VENUES[0]], pools: [], onPick: () => undefined, onClose: () => undefined, inline: true })));
    expect(onlySame).toContain('Same kind of coin');
    expect(onlySame).not.toContain('Changes what you hold');
    expect(onlySame).not.toMatch(/Practice run|Liquid staking Lending/);
  });
  it('with All, every row names its kind of place, and Take both coins out names none', () => {
    const open = (h: Holding) => renderToStaticMarkup(createElement(WhereTo, { holding: h, venues: MOCK_VENUES, pools: MOCK_POOLS, onPick: () => undefined, onClose: () => undefined, inline: true }));
    const kinds = (html: string) => [...html.matchAll(/<span class="wt-cat">([^<]*)<\/span>/g)].map((m) => m[1]);
    const rows = (html: string) => (html.match(/<li class="wt-line">/g) ?? []).length;
    const sol = open(solIdle);
    expect(rows(sol)).toBeGreaterThan(1);
    expect(kinds(sol).length).toBe(rows(sol));
    expect(new Set(kinds(sol)).size).toBeGreaterThan(1);
    for (const k of kinds(sol)) expect(['Lending', 'Liquid staking', 'Liquidity pool']).toContain(k);
    const lp = open(MOCK_LP_HOLDING);
    expect(lp).toContain('Take both coins out');
    expect(kinds(lp).length).toBe(rows(lp) - 1);
  });
});

describe('a holding has one main button', () => {
  it('under $1 a year, or unknown, the rate gap is said instead of dollars', () => {
    expect(gainWords({ extraPerYearUsd: 0.4, apyGain: 5.45 })).toEqual({ usd: null, gap: '5.45%' });
    expect(gainWords({ extraPerYearUsd: 0.49, apyGain: 1 }).usd).toBeNull();
    expect(gainWords({ extraPerYearUsd: 0.5, apyGain: 1 }).usd).toBe('$1');
    expect(gainWords({ extraPerYearUsd: null, apyGain: 2 })).toEqual({ usd: null, gap: '2.00%' });
    expect(gainWords({ extraPerYearUsd: 76.52, apyGain: 6.12 }).usd).toBe('$77');
  });
  it('the tiny holdings note moves to the status line; real warnings stay in the box', () => {
    expect(isSmallNote('1 holding worth under $1 is not shown.')).toBe(true);
    expect(isSmallNote('12 holdings worth under $1 are not shown.')).toBe(true);
    expect(isSmallNote('SOL price is missing from CoinGecko.')).toBe(false);
    expect(smallNote(['x', '2 holdings worth under $1 are not shown.'])).toBe('2 holdings worth under $1 are not shown.');
    expect(walletStatus('now', false, '1 holding worth under $1 is not shown.')).toBe('Read now. 1 holding worth under $1 is not shown.');
  });
});

describe('Maxx what?', () => {
  it('over many random wallets: never the holding already there, no pool share into a pool, same kind first', () => {
    const r = rng(11);
    const all = [usdcIdle, solIdle, kaminoUsdc, MOCK_LP_HOLDING];
    const places = [...MOCK_VENUES.map((venue) => ({ kind: 'venue' as const, venue })), { kind: 'pool' as const, pool: MOCK_POOL }, { kind: 'pool' as const, pool: MOCK_POOL_COMPARE }];
    for (let k = 0; k < 200; k++) {
      const hs = all.filter(() => r() < 0.7);
      const to = places[Math.floor(r() * places.length)];
      const m = moversFor(hs, to);
      if (to.kind === 'pool') {
        expect(m.some((x) => x.h.lp)).toBe(false);
        if (!to.pool.move) expect(m).toEqual([]);
      } else {
        if (!to.venue.actionable || to.venue.protocol === 'watch') expect(m).toEqual([]);
        expect(m.some((x) => x.h.venueId === to.venue.id)).toBe(false);
      }
      const same = m.map((x) => x.same);
      expect(same).toEqual([...same].sort((a, b) => Number(b) - Number(a)));
      for (const x of m) expect(x.same).toBe(staysInKind(x.h, to));
    }
  });
  it('lists the holdings with amount and value, and says one line when none can move', () => {
    const t = text(renderToStaticMarkup(createElement(MoveWhat, { to: lab('move-what').moveWhat!, holdings: MOCK_PORTFOLIO.holdings, onPick: () => undefined, onClose: () => undefined, inline: true })));
    expect(t).toContain('Maxx what? To USDC on Jupiter Lend');
    expect(t).toContain('Same kind of coin 1,735 USDC in Kamino Lend $1,735 Pick');
    expect(t).toContain('Changes what you hold 12.84 SOL in your wallet $1,827 Pick');
    const none = text(renderToStaticMarkup(createElement(MoveWhat, { to: { kind: 'pool', pool: MOCK_POOL }, holdings: [MOCK_LP_HOLDING], onPick: () => undefined, onClose: () => undefined, inline: true })));
    expect(none).toContain('This wallet has nothing that can move here.');
    expect(none).not.toContain('Same kind of coin');
  });
});
