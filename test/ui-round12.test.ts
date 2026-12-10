// Round 12 (10 Dec 2026): no risk words, no Notes, the credit sentence, light by default, Maxx here on each
// movable row of All rates, plain text in the Where column, the maxx words and the wojak. Rendered from the
// /lab sample states, which are the only sample data in the app.
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RiskFlag, Suggestion, Venue } from '../src/lib/types';
import { LAB_STATES, type LabState } from '../src/components/lab/labStates';
import { MOCK_VENUES, MOCK_YIELDS, T } from '../src/lib/client/mock';
import { MOCK_PORTFOLIO } from '../src/lib/client/mock-wallet';
import { MOCK_POOLS } from '../src/lib/client/mock-lp';
import { TopYields } from '../src/components/rates/TopYields';
import { RatesWindow } from '../src/components/rates/RatesWindow';
import { WalletWindow } from '../src/components/wallet/WalletWindow';
import { Suggestions } from '../src/components/wallet/Suggestions';
import { WhereTo } from '../src/components/move/WhereTo';
import { MoveWhat } from '../src/components/move/MoveWhat';
import { MoveDialog } from '../src/components/move/MoveDialog';
import { HowItWorks } from '../src/components/page/HowItWorks';
import { Credit, OUR_WORK } from '../src/components/page/Credit';
import { destinationsFor } from '../src/lib/client/places';
import { topYields } from '../src/components/rates/view';

const r = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => undefined;
const RISK = /Caution|Higher risk/;
const dialog = (s: LabState, practice = s.move!.ctx.practice) =>
  r(createElement(MoveDialog, { ctx: { ...s.move!.ctx, practice }, phase: s.move!.phase, onApprove: noop, onClose: noop, inline: true, sample: true }));
const wallet = (s: LabState) =>
  s.wallet ? r(createElement(WalletWindow, { address: 'sample', mode: 'wallet', load: s.wallet, venues: s.yields.state === 'ok' ? s.yields.data.venues : [], picker: null, onMove: noop, onChoose: noop, onForget: noop, onRetry: noop, busy: false })) : '';
const pools = (s: LabState) => (s.pools ? { state: 'ok' as const, data: { at: '2026-12-03T03:00:00Z', pools: s.pools, warnings: ['GeckoTerminal answered with status 429.'] } } : undefined);
const rates = (s: LabState) => r(createElement(RatesWindow, { load: s.yields, pools: pools(s), sample: true, onMoveHere: noop }));

/** Every screen of one /lab state, as markup. */
function screens(s: LabState): string[] {
  const out = [r(createElement(TopYields, { load: s.yields, onMoveHere: noop })), rates(s), wallet(s)];
  const venues = s.yields.state === 'ok' ? s.yields.data.venues : [];
  for (const h of s.wallet?.state === 'ok' ? s.wallet.data.holdings : []) {
    out.push(r(createElement(WhereTo, { holding: h, venues, pools: s.pools ?? [], onPick: noop, onClose: noop, inline: true })));
  }
  if (s.move) out.push(dialog(s));
  if (s.moveWhat) out.push(r(createElement(MoveWhat, { to: s.moveWhat, holdings: s.wallet?.state === 'ok' ? s.wallet.data.holdings : [], onPick: noop, onClose: noop, inline: true })));
  out.push(r(createElement(HowItWorks)));
  return out;
}

describe('1. no risk word on any screen', () => {
  it('Top yields, All rates, wallet suggestions, Where to? and the plan, across every /lab state', () => {
    expect(LAB_STATES.length).toBeGreaterThan(40);
    for (const s of LAB_STATES) for (const html of screens(s)) expect(html, s.id).not.toMatch(RISK);
  });
  it('All rates Details open and the plan Details carry no risk list either', () => {
    for (const s of LAB_STATES) {
      expect(rates(s), s.id).not.toMatch(/class="risks?|risk-line|No check raised a flag|Source: /);
      if (s.move) expect(dialog(s), s.id).not.toMatch(/class="risk|Plus \d+ more in Details/);
    }
  });
});

describe('1. a place with a danger flag is still left out, silently', () => {
  const danger: RiskFlag = { code: 'small-pool', level: 'danger', text: 'Small.', value: null, source: 'Sample' };
  const top: Venue = { ...MOCK_VENUES[0], id: 'sample-danger', name: 'USDC on Danger Lend', protocolName: 'Danger Lend', rate: { ...MOCK_VENUES[0].rate, apy: 40 }, risk: [danger] };
  const venues = [top, ...MOCK_VENUES];
  it('from Top yields', () => {
    expect(topYields(venues).map((v) => v.id)).not.toContain('sample-danger');
    expect(r(createElement(TopYields, { load: { state: 'ok', data: { ...MOCK_YIELDS, venues } } }))).not.toContain('Danger Lend');
  });
  it('from Where to?', () => {
    const ids = destinationsFor(MOCK_PORTFOLIO.holdings[2], venues, MOCK_POOLS).places.map((p) => p.id);
    expect(ids).not.toContain('sample-danger');
    expect(ids).not.toContain(`jupiter-lend:${T.USDS.mint}`);
  });
  it('from suggestions, even when one arrives for it', () => {
    const h = MOCK_PORTFOLIO.holdings[0];
    const s: Suggestion = { ...MOCK_PORTFOLIO.suggestions[0], holdingId: h.id, venueId: 'sample-danger' };
    const html = r(createElement(Suggestions, { holding: h, suggestions: [s], byId: new Map(venues.map((v) => [v.id, v])), onMove: noop, busy: false, canSign: true }));
    expect(html).not.toContain('Danger Lend');
  });
});

describe('2. no Notes fold', () => {
  it('under All rates, with warnings from both sources', () => {
    const s = LAB_STATES.find((x) => x.id === 'down')!;
    expect(s.yields.state === 'ok' && s.yields.data.warnings.length).toBeGreaterThan(0);
    for (const x of LAB_STATES) expect(rates(x), x.id).not.toMatch(/Notes \(|class="fold notes/);
  });
  it('the rates error state still shows', () => {
    expect(rates(LAB_STATES.find((x) => x.id === 'error')!)).toContain('The rates could not be loaded.');
  });
});

describe('3. the credit sentence', () => {
  it('reads exactly as the owner asked, with both credit links', () => {
    expect(OUR_WORK).toBe('Rates shown are from data. yield0r is not responsible for losses. Do your own research.');
    const html = r(createElement(Credit, { pools: true, note: OUR_WORK, joined: true }));
    expect(html).toContain('Rates shown are from data. yield0r is not responsible for losses. Do your own research.');
    expect(html).toContain('href="https://www.coingecko.com/en/api"');
    expect(html).toContain('href="https://www.geckoterminal.com"');
  });
});
