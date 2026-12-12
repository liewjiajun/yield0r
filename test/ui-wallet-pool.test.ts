import { createElement, type MouseEvent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/components/app/App';
import { WalletWindow } from '../src/components/wallet/WalletWindow';
import * as buttons from '../src/components/ui/Button';
import { Sprite } from '../src/components/ui/Sprite';
import { directPoolFor, destinationsFor } from '../src/lib/client/places';
import { MOCK_VENUES, MOCK_WALLET, MOCK_YIELDS, T } from '../src/lib/client/mock';
import { MOCK_PORTFOLIO, MOCK_PORTFOLIO_BEST } from '../src/lib/client/mock-wallet';
import { MOCK_LP_HOLDING, MOCK_PLAN_POOL, MOCK_POOL, MOCK_POOL_COMPARE } from '../src/lib/client/mock-lp';
import { postPlan, runMove } from '../src/lib/client/run';
import { TIP } from '../src/lib/client/tips';
import type { LpPool } from '../src/lib/lp-types';

const [idle, sol, lent] = MOCK_PORTFOLIO.holdings;
const day = { ...MOCK_POOL, tvlUsd: 10000, fee24hUsd: 5 };
const weekly = { ...day, fee24hUsd: null, fee7dUsd: 100 };
const unrelated = { ...day, tokenA: T.JitoSOL, tokenB: T.USDS, fee24hUsd: 100 };
const compare = { ...MOCK_POOL_COMPARE, tvlUsd: 10000, fee24hUsd: 200 };

describe('a direct pool, separate from personal rates', () => {
  it('matches the actual mint on either side, not a ticker or family', () => {
    expect(directPoolFor(sol, [day])?.other).toEqual(day.tokenB);
    expect(directPoolFor(lent, [day])?.other).toEqual(day.tokenA);
    expect(directPoolFor(sol, [{ ...day, tokenA: { ...T.JitoSOL, symbol: 'SOL' } }])).toBeNull();
    expect(directPoolFor(sol, [{ ...day, tokenB: day.tokenA }])).toBeNull();
    expect(directPoolFor(sol, [unrelated])).toBeNull();
    expect(destinationsFor(sol, [], [unrelated]).places[0].to).toEqual({ kind: 'pool', pool: unrelated });
  });

  it('ranks only actionable pairs by daily gross fees over size, independent of order', () => {
    for (let i = 1; i <= 50; i++) {
      const lower = { ...day, fee24hUsd: i * 10, tvlUsd: 30000, rewardAprPct: 1000 };
      const higher = { ...day, fee24hUsd: i * 5, tokenA: day.tokenB, tokenB: day.tokenA };
      const pools = [weekly, compare, lower, unrelated, higher];
      for (const list of [pools, [...pools].reverse()]) {
        const pick = directPoolFor(sol, list);
        expect(pick?.pool).toBe(higher);
        expect(pick?.other.symbol).toBe('USDC');
        expect(pick?.rate).toBeCloseTo(18.25 * i);
      }
    }
  });

  it('keeps unknown, weekly only and invalid yields out, but accepts a reported zero', () => {
    for (const fee24hUsd of [null, NaN, -1, Infinity]) {
      expect(directPoolFor(sol, [{ ...weekly, fee24hUsd }])).toBeNull();
    }
    for (const tvlUsd of [null, NaN, 0, -1, Infinity, Number.MIN_VALUE]) {
      expect(directPoolFor(sol, [{ ...day, tvlUsd }])).toBeNull();
    }
    expect(directPoolFor(sol, [{ ...day, fee24hUsd: 0 }, weekly])?.rate).toBe(0);
  });

  it('uses the picker tie break without mutating the input or the selected holding', () => {
    const reversed = { ...day, tokenA: day.tokenB, tokenB: day.tokenA };
    const rows = [reversed, day];
    const holding = Object.freeze({ ...sol });
    const first = directPoolFor(holding, rows);
    expect(first?.pool).toBe(day);
    expect(directPoolFor(holding, [day, reversed])).toEqual(first);
    expect(rows[0]).toBe(reversed);
  });

  it('never offers a pool share or the reserved wallet SOL', () => {
    expect(directPoolFor(MOCK_LP_HOLDING, [{ ...day, tokenA: MOCK_LP_HOLDING.token }])).toBeNull();
    expect(directPoolFor({ ...sol, protocol: 'raydium-lp' }, [day])).toBeNull();
    for (const amount of ['0', '0.02', '0.020000001']) expect(directPoolFor({ ...sol, amount }, [day])).toBeNull();
    expect(directPoolFor({ ...sol, amount: '0.01', protocol: 'jupiter-lend' }, [day])?.pool).toBe(day);
  });
});

const noop = () => undefined;
const text = (html: string) => html.replace(/<span[^>]*role="tooltip"[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
const wallet = (pools?: LpPool[], data = MOCK_PORTFOLIO, practice = false, busy = false) => renderToStaticMarkup(createElement(WalletWindow, {
  address: MOCK_WALLET, mode: practice ? 'watch' : 'wallet', load: { state: 'ok', data }, venues: MOCK_VENUES,
  picker: null, onMove: noop, pools, onPool: noop, onChoose: noop, onForget: noop, onRetry: noop, busy,
}));

describe('wallet cards', () => {
  it('leaves earnings and the best suggestion intact, then explains the pool before its action', () => {
    const html = wallet([day]);
    const row = text(html.split('class="holding raised"')[2]);
    expect(row).toMatch(/JitoSOL staking pays 7.21%, about \$132 more a year.*Maxx it.*Also on liquidity pools.*SOL\/USDC on Raydium/);
    expect(row).toMatch(/18.25% yearly gross fee yield.*swaps some SOL for USDC.*Maxx it.*Other places/);
    expect(row.slice(row.indexOf('Also on liquidity pools'))).not.toMatch(/\$|APY|more a year|50%/);
    expect(html.split('class="holdings"')[0]).toBe(wallet().split('class="holdings"')[0]);
    expect(html.match(/<span class="tag sugg-swap">swaps some USDC for SOL<\/span>/g)).toHaveLength(2);
    expect(html).toContain('<span class="tag sugg-swap">swaps some SOL for USDC</span>');
  });

  it('pairs each label with the same paper, arrow, rate and action as the normal choice', () => {
    const cards = wallet([day]).split('class="holding raised"').slice(1);
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      const label = '<p class="wallet-pool-label">Also on liquidity pools</p>';
      expect(card.split(label)).toHaveLength(2);
      const [original, pool] = card.split(label);
      expect(pool).toMatch(/^<div class="sugg wallet-pool"><p class="sugg-text">/);
      const arrow = renderToStaticMarkup(createElement(Sprite, { name: 'arrow', scale: 2, label: '' }));
      expect(original).toContain(arrow);
      expect(pool).toContain(arrow);
      expect(pool).toContain('<span class="num rate">18.25%</span>');
      expect(pool).toContain(TIP.feeYield);
      expect(pool.match(/role="tooltip"/g)).toHaveLength(1);
      expect(pool).toMatch(/aria-label="Maxx it: [^"]+ to the SOL\/USDC pool on Raydium"/);
      expect(pool).toContain('<span class="btn-label">Maxx it</span>');
      expect(original).toContain('<span class="btn-label">Maxx it</span>');
    }
  });

  it('shows the choice even without a normal suggestion and disables it while busy', () => {
    const html = wallet([day], MOCK_PORTFOLIO_BEST, true, true);
    expect(text(html)).toMatch(/Also on liquidity pools.*swaps some USDC for SOL.*Practice run.*Other places/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Practice run: USDC/);
    expect(html).not.toMatch(/Maxx it|Maxx here|Approve in wallet/);
  });

  it('hides the shortcut without daily data or a move, keeping Other places', () => {
    for (const pools of [undefined, [], [weekly, unrelated, compare]]) {
      const html = wallet(pools);
      expect(text(html)).not.toMatch(/Also on liquidity pools|Liquidity pool|swaps some|Part of your/);
      expect(html).not.toContain('wallet-pool');
      expect(text(html)).toContain('Other places');
    }
  });

  it('keeps an existing pool share separate from the option to enter a pool', () => {
    const html = wallet([day], { ...MOCK_PORTFOLIO, holdings: [MOCK_LP_HOLDING], suggestions: [] });
    expect(text(html)).toMatch(/pool share on Raydium.*Other places/);
    expect(text(html)).not.toContain('Also on liquidity pools');
    expect(html).not.toContain('wallet-pool');
  });
});

// Exercise the app callback through useMove. Only the data, wallet and network boundaries are fake.
vi.mock('@solana/wallet-adapter-react', () => ({ useWallet: () => ({ connected: true, publicKey: { toBase58: () => MOCK_WALLET } }) }));
vi.mock('../src/lib/client/useYields', () => ({
  useYields: () => ({ load: { state: 'ok', data: MOCK_YIELDS } }),
  usePortfolio: () => ({ load: { state: 'ok', data: MOCK_PORTFOLIO } }),
}));
vi.mock('../src/components/pools/usePools', () => ({ usePools: () => ({ load: { state: 'ok', data: { pools: [day] } } }) }));
vi.mock('../src/lib/client/run', () => ({ postPlan: vi.fn(), runMove: vi.fn() }));

afterEach(() => vi.restoreAllMocks());

it('plans only the selected holding, even when two hold USDC, without a signer or send', () => {
  const spy = vi.spyOn(buttons, 'Button');
  vi.mocked(postPlan).mockResolvedValue(MOCK_PLAN_POOL);
  renderToStaticMarkup(createElement(App));
  const picks = spy.mock.calls.map(([p]) => p).filter(p => p['aria-label']?.startsWith('Practice run:'));
  expect(picks).toHaveLength(3);
  expect(postPlan).not.toHaveBeenCalled();
  for (const [index, h] of [idle, sol, lent].entries()) {
    picks[index].onClick!({} as MouseEvent<HTMLButtonElement>);
    expect(vi.mocked(postPlan).mock.calls[index][0]).toMatchObject({
      from: { protocol: h.protocol, mint: h.token.mint }, amount: 'max',
      to: { protocol: 'raydium-lp', pool: day.address, mint: day.move!.lpMint },
    });
  }
  expect(postPlan).toHaveBeenCalledTimes(3);
  expect(runMove).not.toHaveBeenCalled();
});
