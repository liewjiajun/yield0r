// Tooltips: every unclear word explains itself, and each sentence is written once in tips.ts. Since round 12
// no risk word shows on screen; that is checked in ui-round12.test.ts. Sample rows live only in tests and /lab.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MOCK_VENUES } from '../src/lib/client/mock';
import { MOCK_PLAN_TWO } from '../src/lib/client/mock-wallet';
import { CATEGORY_TIP, TIP } from '../src/lib/client/tips';
import { Tip, TipMark } from '../src/components/ui/Tip';
import { RatesTable } from '../src/components/rates/RatesTable';
import { venueRow } from '../src/components/rates/rows';
import { PlanView } from '../src/components/move/PlanView';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;');
/** Every tooltip box in the markup: [trigger text, tooltip text]. */
function tips(html: string): { word: string; tip: string }[] {
  const out: { word: string; tip: string }[] = [];
  const re = /<button type="button" class="tip-(?:word|mark)[^"]*"[^>]*>(.*?)<\/button><span id="[^"]+" role="tooltip" class="tip-box" hidden="">([^<]*)<\/span>/g;
  for (const m of html.matchAll(re)) out.push({ word: m[1].replace(/<[^>]+>/g, '').trim(), tip: m[2] });
  return out;
}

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


describe('Not measured and Not reported keep the tooltip that says why', () => {
  it('in All rates', () => {
    const v = MOCK_VENUES.find((x) => x.protocol === 'lst')!;
    const rows = [{ ...v, id: 'unknown', rateUnknown: true }, { ...MOCK_VENUES[0], id: 'nosize', tvlUsd: null }].map(venueRow);
    const t = tips(renderToStaticMarkup(createElement(RatesTable, { rows, caption: 'x' })));
    expect(t).toContainEqual({ word: 'Not measured', tip: esc(TIP.notMeasured) });
    expect(t).toContainEqual({ word: 'Not reported', tip: esc(TIP.notReported) });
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
    const t = tips(renderToStaticMarkup(createElement(PlanView, { plan: MOCK_PLAN_TWO })));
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
