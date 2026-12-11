// Moves into and out of a pool, across kinds of coin, of three transactions, and the 90 second wait.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MovePlan, StatusResponse } from '../src/lib/types';
import { LAB_STATES } from '../src/components/lab/labStates';
import { MoveDialog } from '../src/components/move/MoveDialog';
import { WalletWindow } from '../src/components/wallet/WalletWindow';
import { WhereTo } from '../src/components/move/WhereTo';
import { getAbout, impactLine, leftoverLine, moveTitle, partialHead } from '../src/components/move/words';
import { phaseText } from '../src/components/move/MoveBody';
import { runMove, type RunDeps } from '../src/lib/client/run';
import type { MovePhase } from '../src/lib/client/move';
import { MOCK_VENUES } from '../src/lib/client/mock';
import { MOCK_PLAN_POOL, MOCK_PORTFOLIO_LP, MOCK_POOLS } from '../src/lib/client/mock-lp';
import { MOCK_PORTFOLIO } from '../src/lib/client/mock-wallet';

const text = (html: string) => html.replace(/<span[^>]*role="tooltip"[^>]*>[^<]*<\/span>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([.,])/g, '$1');
const lab = (id: string) => LAB_STATES.find((x) => x.id === id)!;
const dialog = (id: string) => {
  const s = lab(id);
  return text(renderToStaticMarkup(createElement(MoveDialog, { ctx: s.move!.ctx, phase: s.move!.phase, onApprove: () => undefined, onClose: () => undefined, onBack: () => undefined, inline: true })));
};

describe('the plan screen for the new moves', () => {
  it('into a pool: title, the two coins going in, the hold line, no payback, Back', () => {
    const t = dialog('pool-plan');
    expect(moveTitle(lab('pool-plan').move!.ctx)).toBe('Maxx USDC to the SOL/USDC pool on Raydium');
    expect(t).toContain('You put in 1,735 USDC');
    expect(t).toContain('You get about 14.3244 SOL and 863.1625 USDC in the pool');
    expect(t).toContain('You will hold a share of the SOL/USDC pool on Raydium, half of each to start.');
    expect(t).not.toMatch(/Pays back|Payback|Probably not worth it/);
    expect(t).toContain('Back');
  });
  it('out of a pool share: its own title and no payback', () => {
    expect(moveTitle(lab('pool-exit-plan').move!.ctx)).toBe('Maxx your SOL/USDC pool share to USDC on Jupiter Lend');
    expect(dialog('pool-exit-plan')).toContain('You will hold USDC instead of your SOL/USDC pool share. Its value follows the US dollar.');
  });
  it('take both coins out: at least both coins', () => {
    expect(moveTitle(lab('pool-both-plan').move!.ctx)).toBe('Take both coins out of the SOL/USDC pool');
    expect(dialog('pool-both-plan')).toContain('You get about at least 15.8389 SOL and 954.4444 USDC');
  });
  it('to another kind of coin', () => {
    expect(moveTitle(lab('cross-plan').move!.ctx)).toBe('Maxx USDC to JitoSOL staking');
    expect(dialog('cross-plan')).toContain('You will hold JitoSOL instead of USDC. Its value moves with the SOL price.');
    expect(dialog('cross-plan')).not.toContain('more a year');
    expect(dialog('pool-plan')).not.toContain('more a year');
  });
  it('getAbout, leftover and the price impact caution', () => {
    expect(getAbout(MOCK_PLAN_POOL, { to: { protocol: 'wallet', mint: 'x', decimals: 9, symbol: 'SOL' } })).toBeNull();
    expect(leftoverLine(MOCK_PLAN_POOL)).toBe('Stays in your wallet: 4.3375 USDC.');
    expect(leftoverLine({ ...MOCK_PLAN_POOL, leftover: undefined })).toBeNull();
    expect(impactLine(MOCK_PLAN_POOL)).toBeNull();
    const big: MovePlan = { ...MOCK_PLAN_POOL, swap: { ...MOCK_PLAN_POOL.swap!, priceImpactPct: 1.234 } };
    expect(impactLine(big)).toBe('This swap moves the price by 1.23%. You get less than the market rate.');
  });
});

describe('three transactions and their outcomes', () => {
  it('partial uses the plan\'s own words', () => {
    expect(partialHead(MOCK_PLAN_POOL, 2)).toBe('Part 2 of 3 landed and the next did not. Your money is in your wallet as SOL and USDC. Nothing is lost.');
    expect(dialog('pool-partial')).toContain('Part 2 of 3 landed and the next did not. Your money is in your wallet as SOL and USDC. Nothing is lost. See it on Solscan');
  });
  it('a plan without waitsAs keeps today\'s sentence', () => {
    expect(partialHead({ ...MOCK_PLAN_POOL, waitsAs: undefined }, 1)).toBeNull();
    expect(dialog('partial')).toContain('The first part landed and the second did not.');
  });
  it('landed 2 of 3', () => {
    expect(dialog('pool-sending')).toContain('Landed 2 of 3.');
  });
  it('the 90 second wait never says Nothing moved, for the first or a later transaction', () => {
    const first = dialog('wait-timeout');
    expect(first).toContain('yield0r stopped waiting after 90 seconds. The maxx may still land. Check Solscan and your balance before you try again. See it on Solscan');
    expect(first).not.toContain('Nothing moved');
    const later = dialog('wait-timeout-later');
    expect(later).toContain('Part 2 of 3 landed and the next did not. Your money is in your wallet as SOL and USDC. Nothing is lost. See part 2 on Solscan yield0r stopped waiting after 90 seconds.');
    expect(later).not.toContain('Nothing moved');
    expect(later).not.toContain('Back');
  });
});

/** Drives runMove with fake network: every send lands with a signature, and status answers from `answer`. */
async function drive(n: number, answer: (sig: string) => StatusResponse['status']): Promise<MovePhase[]> {
  const plan: MovePlan = { ...MOCK_PLAN_POOL, transactions: Array.from({ length: n }, () => 'x') };
  let sent = 0;
  const deps: RunDeps = {
    sleep: async () => undefined,
    encode: () => 'signed',
    decode: () => ({}) as never,
    post: async <T,>(url: string) => {
      if (url === '/api/move/plan') return plan as T;
      if (url === '/api/move/send') return { ok: true, signature: `sig${sent++}` } as T;
      const sig = /signature=([^&]+)/.exec(url)![1];
      return { status: answer(sig) } as T;
    },
  };
  const out: MovePhase[] = [];
  await runMove(lab('pool-plan').move!.ctx.request, plan, async (t) => t, (p) => out.push(p), undefined, deps);
  return out;
}

describe('runMove', () => {
  it('sends three transactions in order and ends done', async () => {
    const out = await drive(3, () => 'confirmed');
    expect(out.at(-1)).toMatchObject({ k: 'done', sigs: ['sig0', 'sig1', 'sig2'] });
  });
  it('a first transaction still pending after 90 seconds ends as timeout, not failed', async () => {
    const out = await drive(3, () => 'pending');
    expect(out.at(-1)).toMatchObject({ k: 'timeout', landed: 0, sigs: ['sig0'] });
    expect(phaseText(out.at(-1)!, lab('pool-plan').move!.ctx)).not.toContain('Nothing moved');
  });
  it('a later transaction still pending ends as timeout with what landed', async () => {
    const out = await drive(3, (s) => (s === 'sig2' ? 'pending' : 'confirmed'));
    expect(out.at(-1)).toMatchObject({ k: 'timeout', landed: 2, sigs: ['sig0', 'sig1', 'sig2'] });
  });
  it('a later transaction that fails ends partial', async () => {
    const out = await drive(3, (s) => (s === 'sig1' ? 'failed' : 'confirmed'));
    expect(out.at(-1)).toMatchObject({ k: 'partial', sigs: ['sig0'] });
  });
});

describe('wallet and Where to?', () => {
  const win = (pf = MOCK_PORTFOLIO) => text(renderToStaticMarkup(createElement(WalletWindow, {
    address: pf.address, mode: 'wallet', load: { state: 'ok', data: pf }, venues: MOCK_VENUES, picker: null,
    onMove: () => undefined, onChoose: () => undefined, onForget: () => undefined, onRetry: () => undefined, busy: false,
  })));
  it('each holding gets one Maxx it and one small Other places button', () => {
    const t = win();
    expect(t.match(/Other places/g)?.length).toBe(3);
    expect(t.match(/Maxx it/g)?.length).toBe(3);
    expect(t).not.toMatch(/Move somewhere else|more places?$|Show \d+ more/m);
  });
  it('a pool share reads on one line', () => {
    expect(win(MOCK_PORTFOLIO_LP)).toContain('SOL/USDC pool share on Raydium · $1,918 · 15.9185 SOL and 959.2406 USDC · fee yield 24.46%');
    const none = { ...MOCK_PORTFOLIO_LP, holdings: MOCK_PORTFOLIO_LP.holdings.map((h) => (h.lp ? { ...h, usd: null } : h)) };
    expect(win(none)).toContain('SOL/USDC pool share on Raydium · Not measured ·');
  });
  it('Where to? shows chips, a count and short lines, with no risk word and no line about places left out', () => {
    const h = MOCK_PORTFOLIO.holdings[2];
    const t = text(renderToStaticMarkup(createElement(WhereTo, { holding: h, venues: MOCK_VENUES, pools: MOCK_POOLS, onPick: () => undefined, onClose: () => undefined, inline: true })));
    expect(t).toContain('Where to? Maxx your USDC (4.18%)');
    expect(t).toContain('All Lending Liquid staking Liquidity pool');
    // 6 places plus "Your wallet" at the top: a coin in Kamino Lend can come out as itself (owner, 11 Dec 2026).
    expect(t).toContain('7 of 7 places');
    expect(t).toContain('Search 7 of 7 places Your wallet take out as USDC Pick');
    // Short rows: under All, the kind of place and the tag sit under the name, the rate at the right (owner, 11 Dec 2026).
    expect(t).toContain('SOL/USDC pool on Raydium Liquidity pool becomes SOL and USDC 24.46% fee yield Pick');
    expect(t).toContain('JitoSOL staking Liquid staking swaps to JitoSOL 7.21% Pick');
    expect(t).toContain('Same kind of coin USDC on Jupiter Lend Lending 6.12% Pick');
    expect(t.indexOf('Same kind of coin')).toBeLessThan(t.indexOf('Changes what you hold'));
    expect(t).not.toMatch(/Higher risk|Caution|left out/);
  });
});
