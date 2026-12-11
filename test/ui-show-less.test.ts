// Round 8 cuts: one line per holding and per suggestion, a shorter summary, no duplicate staking row in
// Top yields, the header note without the time. Nothing true is deleted and no number is made up.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Venue, YieldsResponse } from '../src/lib/types';
import { MOCK_VENUES, T } from '../src/lib/client/mock';
import { MOCK_PORTFOLIO, MOCK_PORTFOLIO_BEST } from '../src/lib/client/mock-wallet';
import { usdWhole } from '../src/lib/client/format';
import { addsLittle, topYields } from '../src/components/rates/view';
import { otherCoins, walletStatus, walletSummary } from '../src/components/wallet/view';
import { WalletWindow } from '../src/components/wallet/WalletWindow';
import { Footer } from '../src/components/page/Footer';
import { bestRate } from '../src/components/page/odometer';

const AT = '2026-12-04T06:00:00.000Z';
const base = MOCK_VENUES[0];
const venue = (id: string, apy: number, over: Partial<Venue> = {}): Venue => ({
  ...base, id, name: `${id} venue`, rate: { ...base.rate, apy }, actionable: true, rateUnknown: undefined, risk: [], ...over,
});
const vSOL = { ...T.JitoSOL, mint: 'sample-vsol-mint', symbol: 'vSOL' };
const staking = (apy: number, unknown = false) =>
  venue('lst:vsol', apy, { protocol: 'lst', protocolName: 'The Vault', name: 'vSOL staking', deposit: T.SOL, receipt: vSOL, family: 'SOL', rateUnknown: unknown || undefined });
const lend = (apy: number) => venue('kamino:vsol', apy, { protocol: 'kamino-lend', protocolName: 'Kamino Lend', name: 'vSOL on Kamino Lend', deposit: vSOL, family: 'SOL' });
const text = (html: string) => html.replace(/<span[^>]*role="tooltip"[^>]*>[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([.,])/g, '$1');

describe('Top yields leaves out lending a staking coin that barely beats holding it', () => {
  it('drops the lending row when it pays less than 0.1% more than the staking coin itself', () => {
    const list = [staking(5.49), lend(5.49), venue('usdc', 4)];
    expect(addsLittle(lend(5.49), list)).toBe(true);
    expect(addsLittle(lend(5.58), list)).toBe(true);
    expect(addsLittle(lend(5.6), [staking(5.49)])).toBe(false);
    expect(topYields(list).map((v) => v.id)).toEqual(['lst:vsol', 'usdc']);
  });
  it('keeps it when it pays clearly more, when the staking rate is unknown, or when nothing stakes that coin', () => {
    expect(topYields([staking(5.49), lend(6.2)]).map((v) => v.id)).toEqual(['kamino:vsol', 'lst:vsol']);
    expect(addsLittle(lend(5), [staking(0, true), lend(5)])).toBe(false);
    expect(addsLittle(lend(5), [lend(5)])).toBe(false);
    expect(addsLittle(staking(5.49), [staking(5.49)])).toBe(false);
  });
});

describe('wallet summary', () => {
  it('says now and could, in whole dollars', () => {
    expect(walletSummary({ earningPerYearUsd: 52.26, bestPerYearUsd: 238.9 })).toBe('Earning about $52 a year now. Could earn about $239.');
    // A better place too small to change the whole dollars is said in cents, never as "Already in the best places".
    expect(walletSummary({ earningPerYearUsd: 52.26, bestPerYearUsd: 52.4 })).toBe('Earning about $52 a year now. Could earn $0.14 more.');
    expect(walletSummary({ earningPerYearUsd: 0, bestPerYearUsd: 0.32, suggestions: [{} as never] })).toBe('Earning about $0 a year now. Could earn $0.32 more.');
    expect(walletSummary({ earningPerYearUsd: 0, bestPerYearUsd: 0, suggestions: [{} as never] })).toBe('Earning about $0 a year now. A better place is shown below.');
    expect(walletSummary({ earningPerYearUsd: 52.26, bestPerYearUsd: 52.26, suggestions: [] })).toBe('Earning about $52 a year. Already in the best places.');
    expect(walletSummary({ earningPerYearUsd: 0, bestPerYearUsd: null })).toBe('Earning about $0 a year now.');
    expect(walletSummary({ earningPerYearUsd: null, bestPerYearUsd: 10 })).not.toMatch(/\$/);
  });
  it('names the other coins, with their value only when it is known', () => {
    expect(otherCoins({ otherTokens: 0 })).toBeNull();
    expect(otherCoins({ otherTokens: 3, otherUsd: 812.4 })).toBe('Plus 3 other coins worth about $812.');
    expect(otherCoins({ otherTokens: 1, otherUsd: null })).toBe('1 other coin here is not tracked yet.');
    expect(otherCoins({ otherTokens: 2 })).toBe('2 other coins here are not tracked yet.');
  });
  it('keeps the tracked total in the status line, never a made up one', () => {
    expect(walletStatus('just now')).toBe('Read just now.');
    expect(walletStatus('just now', true)).toBe('Sample wallet. Read just now.');
    expect(usdWhole(null)).toBe('unknown');
  });
});

describe('wallet window', () => {
  const render = (data = MOCK_PORTFOLIO, mode: 'wallet' | 'watch' = 'wallet') => renderToStaticMarkup(createElement(WalletWindow, {
    address: data.address, mode, load: { state: 'ok', data }, venues: MOCK_VENUES, picker: null,
    onMove: () => undefined, onForget: () => undefined, onRetry: () => undefined, busy: false,
  }));
  const t = text(render());
  it('puts each holding on one line', () => {
    expect(t).toContain('1,250.5 USDC in your wallet · $1,250 · earns 0%');
    expect(t).toContain('1,735 USDC in Kamino Lend · $1,735 · earns 4.18%');
    expect(t).not.toMatch(/at CoinGecko prices|Earns nothing where it sits/);
  });
  it('puts each suggestion on one line with a swap tag and no risk word or sentence', () => {
    expect(t).toContain('Jupiter Lend pays 6.12%, about $77 more a year Maxx it');
    expect(t).toContain('JitoSOL staking pays 7.21%, about $132 more a year swaps to JitoSOL Maxx it');
    expect(t).not.toMatch(/Caution|Higher risk/);
    expect(t).not.toMatch(/Same coin, no swap|more risk note|all listed in the plan|Rewards are 28%/);
  });
  it('says the summary and the other coins in one short line each', () => {
    expect(t).toContain('Earning about $52 a year now. Could earn about $239.');
    expect(t).toContain('2 other coins here are not tracked yet.');
    expect(t).not.toContain('coins yield0r tracks');
    expect(text(render(MOCK_PORTFOLIO_BEST))).toContain('Already in the best places.');
  });
  it('gives each holding one main button and one small Other places, and no Show N more', () => {
    const html = renderToStaticMarkup(createElement(WalletWindow, {
      address: MOCK_PORTFOLIO.address, mode: 'wallet', load: { state: 'ok', data: MOCK_PORTFOLIO }, venues: MOCK_VENUES, picker: null,
      onMove: () => undefined, onChoose: () => undefined, onForget: () => undefined, onRetry: () => undefined, busy: false,
    }));
    expect(html.match(/>Maxx it</g)?.length).toBe(3);
    expect(text(html).match(/Other places/g)?.length).toBe(3);
    expect(text(html)).not.toMatch(/Show \d+ more/);
  });
  it('says the rate gap, not about $0, and puts the tiny holdings note in the status line', () => {
    const small = { ...MOCK_PORTFOLIO, suggestions: MOCK_PORTFOLIO.suggestions.map((x) => ({ ...x, extraPerYearUsd: 0.3 })), warnings: ['1 holding worth under $1 is not shown.', 'A real warning.'] };
    const t = text(render(small));
    expect(t).toContain('Jupiter Lend pays 6.12%, 6.12% more Maxx it');
    expect(t).not.toContain('$0 more');
    expect(t).toContain('1 holding worth under $1 is not shown.');
    expect(t).not.toContain('coins yield0r tracks');
    expect(t).toContain('Notes on this wallet: A real warning.');
    const src = text(render({ ...MOCK_PORTFOLIO, warnings: ['Kamino did not return this wallet\'s deposits (timeout), so Kamino Lend positions are missing.', 'SOL price is missing from CoinGecko, so its value is not counted.'] }));
    expect(src).not.toContain('Notes on this wallet');
    expect(t.match(/worth under \$1/g)?.length).toBe(1);
    expect(t).not.toContain('The notes on the data sources are under All rates.');
  });
  it('marks a pasted address as a practice run with its tooltip', () => {
    const html = render(MOCK_PORTFOLIO, 'watch');
    expect(html).toContain('>Practice run</button>');
    expect(html).toContain('A pasted address is read only.');
  });
});

describe('header counter and footer', () => {
  it('names only the place under the best rate, and explains the label', () => {
    const y: YieldsResponse = { at: AT, venues: [venue('a', 6.12, { name: 'USDGO on Jupiter Lend' })], warnings: [], attribution: [] };
    const b = bestRate({ state: 'ok', data: y });
    expect(b.note).toBe('USDGO on Jupiter Lend');
    expect(b.tip).not.toMatch(/risk/i);
    // The rule stays without its words: a place with a danger flag is never the headline rate.
    const danger = { code: 'x', level: 'danger' as const, text: 'Small.', value: null, source: 'Sample' };
    const y2: YieldsResponse = { ...y, venues: [...y.venues, venue('b', 30, { name: 'Risky', risk: [danger] })] };
    expect(bestRate({ state: 'ok', data: y2 }).note).toBe('USDGO on Jupiter Lend');
    // The box carries the place itself, so it can show the lender's mark and a "Maxx here" button.
    expect(bestRate({ state: 'ok', data: y2 }).top?.id).toBe('a');
    expect(bestRate({ state: 'loading' }).top).toBeUndefined();
  });
  it('keeps every credit link on one dotted line', () => {
    const html = renderToStaticMarkup(createElement(Footer, { credits: [{ label: 'Yield data by DefiLlama', url: 'https://defillama.com/yields' }] }));
    expect(html).toContain('class="credits"');
    expect(text(html)).toContain('Data by CoinGecko API Yield data by DefiLlama');
  });
});
