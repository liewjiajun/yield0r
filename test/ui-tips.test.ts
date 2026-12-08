// Tooltips: every unclear word explains itself, every Caution says what it is about for that row, and
// each sentence is written once in tips.ts. Sample rows live only in tests and /lab.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RiskFlag, Venue, YieldsResponse } from '../src/lib/types';
import { MOCK_VENUES } from '../src/lib/client/mock';
import { MOCK_PORTFOLIO, MOCK_PLAN_TWO } from '../src/lib/client/mock-wallet';
import { CATEGORY_TIP, TIP, riskTip } from '../src/lib/client/tips';
import { Tip, TipMark } from '../src/components/ui/Tip';
import { TopYields } from '../src/components/rates/TopYields';
import { RatesTable } from '../src/components/rates/RatesTable';
import { venueRow } from '../src/components/rates/rows';
import { WalletWindow } from '../src/components/wallet/WalletWindow';
import { PlanView } from '../src/components/move/PlanView';

const flag = (level: RiskFlag['level'], text: string): RiskFlag => ({ code: 'x', level, text, value: null, source: 'Sample source' });
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;');
/** Every tooltip box in the markup: [trigger text, tooltip text]. */
function tips(html: string): { word: string; tip: string }[] {
  const out: { word: string; tip: string }[] = [];
  const re = /<button type="button" class="tip-(?:word|mark)[^"]*"[^>]*>(.*?)<\/button><span id="[^"]+" role="tooltip" class="tip-box" hidden="">([^<]*)<\/span>/g;
  for (const m of html.matchAll(re)) out.push({ word: m[1].replace(/<[^>]+>/g, '').trim(), tip: m[2] });
  return out;
}

describe('riskTip', () => {
  it('names the worst caution or danger with that row\'s own sentence, and counts the rest', () => {
    expect(riskTip([])).toBeNull();
    expect(riskTip([flag('info', 'Just a note.')])).toBeNull();
    expect(riskTip([flag('caution', 'Rewards are 28% of this rate')])?.text).toBe('Caution: Rewards are 28% of this rate.');
    const two = riskTip([flag('info', 'A note.'), flag('caution', 'Rewards can end.')]);
    expect(two).toEqual({ level: 'caution', word: 'Caution', text: 'Caution: Rewards can end. Plus 1 more in Details.' });
    const d = riskTip([flag('caution', 'C.'), flag('danger', 'The pool is small.'), flag('info', 'I.')]);
    expect(d?.word).toBe('Higher risk');
    expect(d?.text).toBe('Higher risk: The pool is small. Plus 2 more in Details.');
    expect(d?.text).not.toContain('Sample source');
  });
});

describe('the Tip component', () => {
  it('is a real button with aria-expanded and aria-describedby pointing at a hidden tooltip', () => {
    const html = renderToStaticMarkup(createElement(Tip, { text: 'Hello there.' }, 'Word'));
    const id = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(html).toMatch(/^<span class="tip /);
    expect(html).toContain('<button type="button" class="tip-word" aria-describedby=');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(`<span id="${id}" role="tooltip" class="tip-box" hidden="">Hello there.</span>`);
    const mark = renderToStaticMarkup(createElement(TipMark, { text: 'Why.', label: 'What Rate means' }));
    expect(mark).toContain('class="tip-mark raised" aria-label="What Rate means"');
    expect(mark).toContain('>?</span>');
  });
});

const yields = (venues: Venue[]): YieldsResponse => ({ at: '2026-12-04T06:00:00.000Z', venues, warnings: [], attribution: [] });

describe('every Caution and Higher risk word has a tooltip with its reason', () => {
  const check = (html: string, venues: Venue[]) => {
    const words = tips(html).filter((t) => t.word === 'Caution' || t.word === 'Higher risk');
    expect(words.length).toBeGreaterThan(0);
    const reasons = new Set(venues.map((v) => riskTip(v.risk)?.text).filter(Boolean));
    for (const w of words) {
      expect(w.tip.startsWith(`${w.word}: `)).toBe(true);
      expect(w.tip.length).toBeGreaterThan(w.word.length + 8);
      expect(reasons.has(w.tip.replace(/&#x27;/g, "'").replace(/&amp;/g, '&'))).toBe(true);
    }
    // No bare Caution word outside a tooltip trigger.
    const bare = html.replace(/<button type="button" class="tip-word"[^>]*>(Caution|Higher risk)<\/button>/g, '').replace(/role="tooltip"[^>]*>[^<]*</g, '><');
    expect(bare).not.toMatch(/>(Caution|Higher risk)</);
  };
  it('in Top yields', () => {
    check(renderToStaticMarkup(createElement(TopYields, { load: { state: 'ok', data: yields(MOCK_VENUES) } })), MOCK_VENUES);
  });
  it('in All rates', () => {
    check(renderToStaticMarkup(createElement(RatesTable, { rows: MOCK_VENUES.map(venueRow), caption: 'x' })), MOCK_VENUES);
  });
  it('in wallet suggestions', () => {
    const html = renderToStaticMarkup(createElement(WalletWindow, {
      address: MOCK_PORTFOLIO.address, mode: 'wallet', load: { state: 'ok', data: MOCK_PORTFOLIO }, venues: MOCK_VENUES, picker: null,
      onMove: () => undefined, onForget: () => undefined, onRetry: () => undefined, busy: false,
    }));
    check(html, MOCK_VENUES);
  });
  it('next to the plan\'s Details button', () => {
    const v = MOCK_VENUES[0];
    check(renderToStaticMarkup(createElement(PlanView, { plan: MOCK_PLAN_TWO, venue: v })), [v]);
  });
});

describe('the words in the table each carry their tooltip', () => {
  it('All rates: Rate, Size and each category', () => {
    const html = renderToStaticMarkup(createElement(RatesTable, { rows: MOCK_VENUES.map(venueRow), caption: 'x' }));
    const t = tips(html);
    expect(t).toContainEqual({ word: '?', tip: esc(TIP.rate) });
    expect(t).toContainEqual({ word: '?', tip: esc(TIP.size) });
    expect(t).toContainEqual({ word: 'Lending', tip: esc(CATEGORY_TIP.lending) });
    expect(t).toContainEqual({ word: 'Liquid staking', tip: esc(CATEGORY_TIP.staking) });
    expect(t).toContainEqual({ word: 'Compare only', tip: esc(TIP.compareOnly) });
  });
  it('the plan: You get about, Cost', () => {
    const t = tips(renderToStaticMarkup(createElement(PlanView, { plan: MOCK_PLAN_TWO, venue: MOCK_VENUES[0] })));
    expect(t).toContainEqual({ word: 'You get about', tip: esc(TIP.getAbout) });
    expect(t).toContainEqual({ word: 'Cost', tip: esc(TIP.cost) });
  });
});

describe('each tooltip sentence is written once', () => {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(f)) files.push(p);
    }
  };
  walk(new URL('../src/components', import.meta.url).pathname);
  it('no component repeats a sentence from tips.ts', () => {
    const all = [...Object.values(TIP), ...Object.values(CATEGORY_TIP)];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const s of all) expect(src.includes(s), `${f} repeats "${s}"`).toBe(false);
    }
  });
  it('keeps to plain punctuation: no long dashes', () => {
    for (const s of [...Object.values(TIP), ...Object.values(CATEGORY_TIP)]) expect(s).not.toMatch(/[\u2013\u2014]| - /);
  });
});
