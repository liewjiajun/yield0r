// Round 12 (10 Dec 2026), second half: light by default, Maxx here on each movable row of All rates, plain
// text in the Where column, the maxx words and the wojak. Rendered from the /lab sample states.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LAB_STATES, type LabState } from '../src/components/lab/labStates';
import { MOCK_VENUES } from '../src/lib/client/mock';
import { MOCK_POOL, MOCK_POOL_COMPARE } from '../src/lib/client/mock-lp';
import { RatesTable } from '../src/components/rates/RatesTable';
import { TopYields } from '../src/components/rates/TopYields';
import { lpRow, venueRow } from '../src/components/rates/rows';
import { WalletWindow } from '../src/components/wallet/WalletWindow';
import { MoveDialog } from '../src/components/move/MoveDialog';
import { MoveWhat } from '../src/components/move/MoveWhat';
import { WhereTo } from '../src/components/move/WhereTo';
import { HowItWorks } from '../src/components/page/HowItWorks';
import { Yielding, YIELDING_ALT, YIELDING_CAPTION } from '../src/components/ui/Yielding';
import { DEFAULT_THEME, THEME_KEY, themeScript } from '../src/lib/client/theme';

const r = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => undefined;
const lab = (id: string) => LAB_STATES.find((s) => s.id === id)!;

/** Runs the first paint script against a fake page: what data-theme it sets, given storage and the system. */
function firstPaint(saved: string | null, systemLight: boolean): string | null {
  let theme: string | null = null;
  const root = { setAttribute: (k: string, v: string) => { if (k === 'data-theme') theme = v; } };
  const document = { documentElement: root, createElement: () => ({}), head: { appendChild: noop } };
  const window = { matchMedia: () => ({ matches: systemLight }) };
  const localStorage = { getItem: (k: string) => (k === THEME_KEY ? saved : null) };
  runInNewContext(themeScript, { document, window, localStorage, getComputedStyle: () => ({ backgroundColor: 'x' }) });
  return theme;
}

describe('4. light is the default', () => {
  it('no saved choice gets light, whatever the system asks for; a saved choice is honoured', () => {
    expect(DEFAULT_THEME).toBe('light');
    expect(firstPaint(null, false)).toBe('light');
    expect(firstPaint(null, true)).toBe('light');
    expect(firstPaint('dark', true)).toBe('dark');
    expect(firstPaint('light', false)).toBe('light');
    expect(firstPaint('purple', false)).toBe('light');
    expect(themeScript).not.toContain('prefers-color-scheme');
  });
  it('the server HTML and the theme colour agree with it', () => {
    const layout = readFileSync(new URL('../src/app/layout.tsx', import.meta.url), 'utf8');
    expect(layout).toContain('data-theme={DEFAULT_THEME}');
    expect(layout).not.toMatch(/themeColor|#000033/);
  });
});

describe('5. Maxx here on the row of All rates', () => {
  const html = r(createElement(RatesTable, { rows: [...MOCK_VENUES.map(venueRow), lpRow(MOCK_POOL), lpRow(MOCK_POOL_COMPARE)], caption: 'x', onMoveHere: noop }));
  const bodies = html.split('<tbody').slice(1);
  const rowOf = (name: string) => bodies.find((b) => b.includes(name))!;
  const visible = (b: string) => b.split('<tr class="venue-body"')[0];
  it('a movable row has exactly one Maxx here, on the row itself, none in Details', () => {
    for (const v of MOCK_VENUES.filter((x) => x.actionable && x.protocol !== 'watch')) {
      const b = rowOf(`>${v.name.split(' ').slice(1).join(' ')}`) ?? rowOf(v.name);
      expect(b.match(/>Maxx here</g)?.length, v.id).toBe(1);
      expect(visible(b), v.id).toContain('>Maxx here<');
    }
    // Round 13: Details no longer say "You can maxx into this pool", so the row is found by its name.
    const pool = bodies.find((b) => b.includes(`${MOCK_POOL.tokenA.symbol} / ${MOCK_POOL.tokenB.symbol} on ${MOCK_POOL.dex}<`))!;
    expect(pool.match(/>Maxx here</g)?.length).toBe(1);
    expect(visible(pool)).toContain('>Maxx here<');
  });
  it('a row yield0r cannot maxx into has none', () => {
    const watch = bodies.find((b) => b.includes('USDT on Drift'))!;
    expect(watch).not.toContain('Maxx here');
    const cmp = bodies.find((b) => b.includes(`on ${MOCK_POOL_COMPARE.dex}`))!;
    expect(cmp).not.toContain('Maxx here');
  });
  it('6. no link in a Where cell', () => {
    const wheres = [...html.matchAll(/<th scope="row" class="c-where">(.*?)<\/th>/g)].map((m) => m[1]);
    expect(wheres.length).toBe(MOCK_VENUES.length + 2);
    for (const w of wheres) expect(w).not.toContain('<a ');
  });
});

/** Buttons, headings, dialog titles and fold labels in a piece of markup. */
function labels(html: string): string[] {
  const re = /<(button|h[1-6]|summary)\b[^>]*>(.*?)<\/\1>/g;
  return [...html.matchAll(re)].map((m) => m[2].replace(/<span class="sr">.*?<\/span>/g, '').replace(/<[^>]+>/g, '').trim());
}

describe('7. the action is called maxx', () => {
  const all = LAB_STATES.flatMap((s: LabState) => {
    const venues = s.yields.state === 'ok' ? s.yields.data.venues : [];
    const h = s.wallet?.state === 'ok' ? s.wallet.data.holdings : [];
    const out = [r(createElement(TopYields, { load: s.yields, onMoveHere: noop })), r(createElement(HowItWorks))];
    if (s.wallet) out.push(r(createElement(WalletWindow, { address: 'sample', mode: 'wallet', load: s.wallet, venues, picker: null, onMove: noop, onChoose: noop, onForget: noop, onRetry: noop, busy: false })));
    if (s.move) out.push(r(createElement(MoveDialog, { ctx: s.move.ctx, phase: s.move.phase, onApprove: noop, onClose: noop, inline: true, sample: true })));
    if (s.moveWhat) out.push(r(createElement(MoveWhat, { to: s.moveWhat, holdings: h, onPick: noop, onClose: noop, inline: true })));
    if (h[0]) out.push(r(createElement(WhereTo, { holding: h[0], venues, pools: s.pools ?? [], onPick: noop, onClose: noop, inline: true })));
    return out.map((html) => ({ id: s.id, html }));
  });
  it('no button, heading or dialog title says move, in any /lab state', () => {
    for (const { id, html } of all) for (const l of labels(html)) expect(l, `${id}: ${l}`).not.toMatch(/\bmov(e|es|ed|ing)\b/i);
  });
  it('Maxx it, Maxx here and How yieldmaxxing works each appear where they should', () => {
    const mine = all.filter((x) => x.id === 'holdings').flatMap((x) => labels(x.html));
    expect(mine).toContain('Maxx it');
    expect(mine).toContain('Maxx here');
    expect(labels(r(createElement(HowItWorks)))).toContain('How yieldmaxxing works');
    expect(r(createElement(HowItWorks))).toContain('More on yieldmaxxing');
  });
  it('the done line opens Yieldmaxxed. and keeps its numbers', () => {
    const t = r(createElement(MoveDialog, { ctx: lab('done').move!.ctx, phase: lab('done').move!.phase, onApprove: noop, onClose: noop, inline: true }));
    expect(t.replace(/<[^>]+>/g, '')).toMatch(/Yieldmaxxed\. Your 1,735 USDC moved to USDS on Jupiter Lend and you got at least 1,725\.45 USDS\./);
  });
});

describe('9. the wojak', () => {
  const count = (html: string) => (html.match(/class="yielding"/g) ?? []).length;
  const dlg = (id: string, practice?: boolean) => {
    const s = lab(id);
    return r(createElement(MoveDialog, { ctx: { ...s.move!.ctx, practice: practice ?? s.move!.ctx.practice }, phase: s.move!.phase, onApprove: noop, onClose: noop, inline: true }));
  };
  it('renders the exact caption and alt text, at whole multiples, with its size set', () => {
    const html = r(createElement(Yielding));
    expect(YIELDING_CAPTION).toBe('ahhh im yieldinggggg');
    expect(html).toContain('<figcaption class="yielding-cap">ahhh im yieldinggggg</figcaption>');
    expect(html).toContain(`alt="${YIELDING_ALT}"`);
    expect(YIELDING_ALT).toBe('Wojak crying with joy');
    expect(html).toContain('src="/wojak/yielding.png" width="192" height="192"');
  });
  it('the done phase has it once, above the Yieldmaxxed line', () => {
    for (const id of ['done', 'restake-done', 'pool-done']) {
      if (!LAB_STATES.some((s) => s.id === id)) continue;
      const html = dlg(id);
      expect(count(html), id).toBe(1);
      expect(html.indexOf('class="yielding"')).toBeLessThan(html.indexOf('Yieldmaxxed.'));
    }
  });
  it('failed, partial, rejected, timed out and practice have none', () => {
    for (const s of LAB_STATES.filter((x) => x.move && x.move.phase.k !== 'done')) expect(count(dlg(s.id)), s.id).toBe(0);
    expect(count(dlg('done', true))).toBe(0);
  });
  it('the explainer shows it once in step three before More on yieldmaxxing', () => {
    const how = r(createElement(HowItWorks));
    expect(count(how)).toBe(1);
    const third = how.indexOf('3. Review the plan');
    expect(third).toBeGreaterThan(0);
    const step = how.slice(third, how.indexOf('</li>', third));
    expect(count(step)).toBe(1);
    expect(step).toContain(YIELDING_CAPTION);
    expect(how.indexOf('class="yielding"')).toBeLessThan(how.indexOf('<details'));
    expect(how.indexOf('class="yielding"')).toBeLessThan(how.indexOf('More on yieldmaxxing'));
  });
});
