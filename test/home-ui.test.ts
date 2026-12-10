// The home page overview and the rates table, rendered to HTML from typed sample rows. Sample rows live
// only in this test and in /lab: the real page shows nothing but /api/yields.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RiskFlag, Venue, YieldsResponse } from '../src/lib/types';
import type { Load } from '../src/lib/client/load';
import { MOCK_VENUES } from '../src/lib/client/mock';
import { TopYields } from '../src/components/rates/TopYields';
import { RatesTable } from '../src/components/rates/RatesTable';
import { RatesWindow } from '../src/components/rates/RatesWindow';
import { StillBuilding } from '../src/components/page/StillBuilding';
import { HowItWorks } from '../src/components/page/HowItWorks';
import { topByFamily, topYields } from '../src/components/rates/view';
import { venueRow } from '../src/components/rates/rows';

const AT = '2026-12-04T06:00:00.000Z';
const base = MOCK_VENUES[0];
const flag = (level: RiskFlag['level'], text = `A ${level} sentence.`): RiskFlag => ({ code: 'x', level, text, value: null, source: 'Sample source' });
const venue = (id: string, apy: number, over: Partial<Venue> = {}): Venue => ({
  ...base, id, name: `${id} venue`, rate: { ...base.rate, apy }, actionable: true, rateUnknown: undefined, risk: [], ...over,
});
const data = (venues: Venue[], warnings: string[] = []): YieldsResponse =>
  ({ at: AT, venues, warnings, attribution: [] }) as unknown as YieldsResponse;
const ok = (d: YieldsResponse): Load<YieldsResponse> => ({ state: 'ok', data: d });
/** Visible text: tooltip boxes left out (tested on their own), no space before a full stop or comma. */
const text = (html: string) => html.replace(/<span[^>]*role="tooltip"[^>]*>[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([.,])/g, '$1');

describe('top yields overview', () => {
  it('shows at most five, highest rate first, never a rate that could not be measured or a compare only row', () => {
    const rows = [
      venue('a', 3), venue('b', 9), venue('unknown', 0, { rateUnknown: true }), venue('c', 7), venue('d', 5),
      venue('compare', 20, { actionable: false }), venue('e', 4), venue('f', 1), venue('unknown-high', 50, { rateUnknown: true }),
    ];
    expect(topYields(rows).map((v) => v.id)).toEqual(['b', 'c', 'd', 'e', 'a']);
    expect(topYields([venue('x', 0, { rateUnknown: true })])).toEqual([]);
  });

  it('splits into Stables and SOL, three each, by the same rules, judged per family over many lists', () => {
    let seed = 3;
    const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    for (let k = 0; k < 200; k++) {
      const rows = Array.from({ length: 2 + Math.floor(r() * 12) }, (_, i) =>
        venue(`v${i}`, Math.round(r() * 1200) / 100, { family: r() < 0.5 ? 'USD' : r() < 0.8 ? 'SOL' : 'OTHER', rateUnknown: r() < 0.2 ? true : undefined, actionable: r() < 0.85 }),
      );
      const all = topYields(rows, rows.length);
      for (const f of ['USD', 'SOL'] as const) {
        const got = topByFamily(rows, f);
        expect(got).toEqual(all.filter((v) => v.family === f).slice(0, 3));
        expect(got.every((v) => v.actionable && v.rateUnknown !== true)).toBe(true);
      }
    }
    const html = text(renderToStaticMarkup(createElement(TopYields, { load: ok(data([venue('b', 9.5)])) })));
    expect(html).toContain('Stables USDC Jupiter Lend 9.50%');
    expect(html).toContain('SOL No measured rate right now.');
  });

  it('gives each row Maxx here only when a handler is passed, and it hands back that place', () => {
    const v = venue('b', 9.5);
    expect(text(renderToStaticMarkup(createElement(TopYields, { load: ok(data([v])) })))).not.toContain('Maxx here');
    const t = text(renderToStaticMarkup(createElement(TopYields, { load: ok(data([v])), onMoveHere: () => undefined })));
    expect(t).toContain('USDC Jupiter Lend 9.50% Maxx here to b venue');
  });

  it('leaves a place with a danger flag out of Top yields, and shows a caution place with no word', () => {
    const rows = [venue('safe', 5), venue('risky', 20, { risk: [flag('danger')] }), venue('care', 7, { risk: [flag('caution')] })];
    expect(topYields(rows).map((v) => v.id)).toEqual(['care', 'safe']);
    const t = text(renderToStaticMarkup(createElement(TopYields, { load: ok(data(rows)) })));
    expect(t).toContain('USDC Jupiter Lend 7.00% USDC Jupiter Lend 5.00%');
    expect(t).not.toContain('20.00%');
  });

  it('draws one line per rate with coin, venue and rate, and one primary action', () => {
    const html = renderToStaticMarkup(createElement(TopYields, { load: ok(data([venue('b', 9.5, { risk: [flag('caution')] }), venue('c', 7)])) }));
    const t = text(html);
    expect(t).toContain('Top yields now');
    expect(t).toContain('USDC Jupiter Lend 9.50%');
    expect(t).toContain('USDC Jupiter Lend 7.00%');
    expect(t).not.toContain('A caution sentence.');
    expect(t).not.toContain('Check your wallet');
  });

  it('loads as grey blocks and says one short line plus one action when empty', () => {
    const l = renderToStaticMarkup(createElement(TopYields, { load: { state: 'loading' } }));
    expect(l).toContain('skel-block');
    expect(text(l)).not.toMatch(/seconds/);
    const z = text(renderToStaticMarkup(createElement(TopYields, { load: ok(data([])), onRetry: () => undefined })));
    expect(z).toContain('No rates came back this time. Check again');
  });
});

describe('rates table', () => {
  const v = venue('r', 6.12, { risk: [flag('info', 'An info sentence.'), flag('danger', 'A danger sentence.')] });
  const html = renderToStaticMarkup(createElement(RatesTable, { rows: [venueRow(v)], caption: 'Dollar rates' }));
  const row = html.split('<tr class="venue-body"')[0];

  it('shows where, category, rate, size and Details per row, and no risk word or sentence', () => {
    const t = text(row);
    expect(t).toContain('r venue');
    expect(t).toContain('6.12%');
    expect(t).toContain('Lending');
    expect(t).not.toContain('Interest');
    expect(t).not.toContain('30 day');
    expect(t).toContain('$412.0M');
    expect(row).not.toMatch(/Higher risk|Caution|sentence|Plus \d+ more/);
    expect(t).toContain('Details');
    const head = text(html.slice(0, html.indexOf('</thead>')));
    expect(head).toContain('Where Category Rate');
    expect(head).not.toMatch(/You earn|30 day average/);
  });

  it('keeps the source and the averages in the hidden details row, and no risk sentence there', () => {
    expect(html).toMatch(/<tr class="venue-body" id="[^"]+" hidden="">/);
    const details = text(html.slice(html.indexOf('<tr class="venue-body"')));
    expect(details).not.toMatch(/A danger sentence|An info sentence|Source: Sample source|No check raised a flag/);
    expect(details).toContain('Jupiter Lend, compounded daily');
    expect(details).toContain('You earn: Interest');
    expect(details).toMatch(/30 day average: (\d+\.\d\d%|Not reported)/);
  });

  it('shows no Notes fold: the source notes stay in the API answer only', () => {
    const w = renderToStaticMarkup(createElement(RatesWindow, { load: ok(data([v], ['CoinGecko had no history for 2 coins.'])) }));
    expect(w).not.toMatch(/class="fold notes|Notes \(/);
    expect(text(w)).not.toContain('CoinGecko had no history for 2 coins.');
    expect(text(w)).toContain('r venue');
  });
});

describe('quieter sections', () => {
  it('keeps the how it works detail and the not yet list, folded', () => {
    const how = renderToStaticMarkup(createElement(HowItWorks));
    // One closed fold named "How yieldmaxxing works" holds the three steps and "More on yieldmaxxing".
    expect(how).toContain('<details class="fold how-fold"><summary><span class="fold-label">How yieldmaxxing works</span>');
    expect(how).not.toContain('<details class="fold how-fold" open');
    expect(how.indexOf('3. Put it in')).toBeGreaterThan(how.indexOf('<details'));
    expect(how.indexOf('More on yieldmaxxing')).toBeLessThan(how.indexOf('</details>'));
    expect(text(how)).toContain('A plan that fails the test is never offered for signing.');
    const build = renderToStaticMarkup(createElement(StillBuilding));
    expect(build).toContain('<details class="fold">');
    expect(text(build)).toContain('Kamino vaults');
  });
});

describe('still being built', () => {
  it('lists concentrated pool deposits, not pool positions in general', () => {
    const t = text(renderToStaticMarkup(createElement(StillBuilding)));
    expect(t).toContain('Deposits into concentrated liquidity pools (Orca, Raydium CLMM, Meteora)');
    expect(t).not.toContain('wallet positions in liquidity pools');
  });
});
