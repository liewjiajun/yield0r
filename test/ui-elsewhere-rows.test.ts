// Round 13 (10 Dec 2026): every row of All rates has exactly one action, "Maxx here" or "Go to <place>",
// and the screen never says in words whether a row can be maxxed. Rendered from the /lab sample states.
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LAB_STATES, type LabState } from '../src/components/lab/labStates';
import { MOCK_VENUES } from '../src/lib/client/mock';
import { MOCK_POOLS } from '../src/lib/client/mock-lp';
import { RatesWindow } from '../src/components/rates/RatesWindow';
import { RatesTable } from '../src/components/rates/RatesTable';
import { TopYields } from '../src/components/rates/TopYields';
import { WalletWindow } from '../src/components/wallet/WalletWindow';
import { WhereTo } from '../src/components/move/WhereTo';
import { MoveDialog } from '../src/components/move/MoveDialog';
import { MoveWhat } from '../src/components/move/MoveWhat';
import { HowItWorks } from '../src/components/page/HowItWorks';
import { allRows } from '../src/components/rates/rows';
import { rowMovable } from '../src/components/rates/view';
import { elsewhere } from '../src/lib/client/elsewhere';

const r = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => undefined;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;');
const pools = (s: LabState) => (s.pools ? { state: 'ok' as const, data: { at: '2026-12-03T03:00:00Z', pools: s.pools, warnings: [] } } : undefined);

/** Every screen of one /lab state, as markup. */
function screens(s: LabState): string[] {
  const venues = s.yields.state === 'ok' ? s.yields.data.venues : [];
  const h = s.wallet?.state === 'ok' ? s.wallet.data.holdings : [];
  const out = [r(createElement(TopYields, { load: s.yields, onMoveHere: noop })), r(createElement(RatesWindow, { load: s.yields, pools: pools(s), sample: true, onMoveHere: noop })), r(createElement(HowItWorks))];
  if (s.wallet) out.push(r(createElement(WalletWindow, { address: 'sample', mode: 'wallet', load: s.wallet, venues, picker: null, onMove: noop, onChoose: noop, onForget: noop, onRetry: noop, busy: false })));
  for (const x of h) out.push(r(createElement(WhereTo, { holding: x, venues, pools: s.pools ?? [], onPick: noop, onClose: noop, inline: true })));
  if (s.move) out.push(r(createElement(MoveDialog, { ctx: s.move.ctx, phase: s.move.phase, onApprove: noop, onClose: noop, inline: true, sample: true })));
  if (s.moveWhat) out.push(r(createElement(MoveWhat, { to: s.moveWhat, holdings: h, onPick: noop, onClose: noop, inline: true })));
  return out;
}

describe('no screen says whether a row can be maxxed', () => {
  it('no "Compare only", no "Can maxx" and no "You can maxx into this pool" in any /lab state', () => {
    expect(LAB_STATES.length).toBeGreaterThan(40);
    for (const s of LAB_STATES) for (const html of screens(s)) expect(html, s.id).not.toMatch(/Compare only|Can maxx|You can maxx into this pool/i);
  });
  it('the filter row has no maxx select', () => {
    const html = r(createElement(RatesWindow, { load: LAB_STATES.find((s) => s.id === 'nowallet')!.yields, sample: true }));
    expect(html).toContain('aria-label="Filter rates"');
    expect([...html.matchAll(/<label for="[^"]+">([^<]+)<\/label>/g)].map((m) => m[1])).toEqual(['Category', 'Asset type', 'Asset', 'Protocol', 'Search', 'Sort by']);
  });
});

describe('each row of All rates has exactly one action', () => {
  const rows = allRows(MOCK_VENUES, MOCK_POOLS);
  const html = r(createElement(RatesTable, { rows, caption: 'x', onMoveHere: noop }));
  const bodies = html.split('<tbody').slice(1);
  const visible = (b: string) => b.split('<tr class="venue-body"')[0];
  const goLinks = (b: string) => [...visible(b).matchAll(/<a class="btn raised btn-small" href="([^"]+)" target="_blank" rel="noopener noreferrer"><span class="btn-label">(Go to [^<]+)<span class="sr"> for [^<]+ \(opens in a new tab\)<\/span><\/span><\/a>/g)];

  it('one body per row, with both kinds present', () => {
    expect(bodies.length).toBe(rows.length);
    expect(rows.some(rowMovable)).toBe(true);
    expect(rows.some((x) => !rowMovable(x))).toBe(true);
  });
  it('a movable row has one Maxx here and no Go to', () => {
    rows.forEach((row, i) => {
      if (!rowMovable(row)) return;
      expect(bodies[i].match(/>Maxx here</g)?.length, row.id).toBe(1);
      expect(bodies[i], row.id).not.toContain('Go to');
    });
  });
  it('every other row has one Go to link, new tab, noopener noreferrer, and its tooltip next to it', () => {
    rows.forEach((row, i) => {
      if (rowMovable(row)) return;
      const go = elsewhere(row)!;
      expect(go, row.id).not.toBeNull();
      const links = goLinks(bodies[i]);
      expect(links.length, row.id).toBe(1);
      expect(links[0][1]).toBe(esc(go.url));
      expect(links[0][2]).toBe(go.label);
      expect(bodies[i]).not.toContain('Maxx here');
      expect(visible(bodies[i])).toMatch(new RegExp(`class="tip-mark raised" aria-label="Why ${go.label.replace(/^Go/, 'go')}"[^>]*><span aria-hidden="true">\\?</span></button><span id="[^"]+" role="tooltip" class="tip-box" hidden="">${esc(go.tip).replace(/[.?()]/g, '\\$&')}</span>`));
    });
  });
  it('the Where cell stays plain text', () => {
    const wheres = [...html.matchAll(/<th scope="row" class="c-where">(.*?)<\/th>/g)].map((m) => m[1]);
    expect(wheres.length).toBe(rows.length);
    for (const w of wheres) expect(w).not.toContain('<a ');
  });
  it('the sample rows cover a pool, a watch venue and their links', () => {
    expect(rows.filter((x) => !rowMovable(x)).map((x) => elsewhere(x)!.label).sort()).toEqual(['Go to DefiLlama', 'Go to Orca']);
  });
  it('with no Maxx handler a movable row shows no action and an other row still links', () => {
    const quiet = r(createElement(RatesTable, { rows, caption: 'x' }));
    expect(quiet).not.toContain('Maxx here');
    expect(quiet.match(/>Go to /g)?.length).toBe(rows.filter((x) => !rowMovable(x)).length);
  });
});
