// Where the amount box shows, payback on the money that moves, and a new amount rebuilding the request.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { withAmount, type MovePhase } from '../src/lib/client/move';
import { MOCK_PLAN_FAILED, MOCK_PLAN_ONE } from '../src/lib/client/mock-wallet';
import { LAB_STATES } from '../src/components/lab/labStates';
import { MoveDialog } from '../src/components/move/MoveDialog';
import { movingUsd, showsAmount } from '../src/components/move/MoveBody';

const lab = (id: string) => LAB_STATES.find((x) => x.id === id)!;
const noop = () => undefined;
const html = (id: string, phase?: MovePhase, withBox = true) => {
  const s = lab(id);
  return renderToStaticMarkup(
    createElement(MoveDialog, {
      ctx: s.move!.ctx, phase: phase ?? s.move!.phase, onApprove: noop, onClose: noop, inline: true, sample: true,
      onAmount: withBox ? noop : undefined, amountDraft: s.amountDraft,
    }),
  );
};
const hasBox = (h: string) => h.includes('class="amt"');
const plan = MOCK_PLAN_ONE;

describe('where the amount box shows', () => {
  const sent: MovePhase[] = [
    { k: 'planning' },
    { k: 'refresh', plan },
    { k: 'requote', plan, shownMin: '1' },
    { k: 'wallet', plan },
    { k: 'sending', plan, i: 0, landed: 0, sigs: [] },
    { k: 'done', plan, sigs: ['a'] },
    { k: 'partial', plan, sigs: ['a'], error: 'x' },
    { k: 'failed', plan, sigs: ['a'], error: 'x' },
    { k: 'timeout', plan, sigs: ['a'], landed: 0 },
    { k: 'rejected', plan },
  ];

  it('shows for a plan, a failed plan, and a failure with nothing sent', () => {
    expect(showsAmount({ k: 'plan', plan })).toBe(true);
    expect(showsAmount({ k: 'plan', plan: MOCK_PLAN_FAILED })).toBe(true);
    expect(showsAmount({ k: 'failed', plan: null, sigs: [], error: 'x' })).toBe(true);
    expect(hasBox(html('plan1'))).toBe(true);
    expect(hasBox(html('planfail'))).toBe(true);
    expect(hasBox(html('failed'))).toBe(true);
    expect(hasBox(html('practice'))).toBe(true);
  });

  it.each(sent.map((p) => [p.k + (p.k === 'failed' ? ' after a send' : ''), p] as const))('never shows while %s', (_, p) => {
    expect(showsAmount(p)).toBe(false);
    expect(hasBox(html('plan1', p))).toBe(false);
  });

  it('never shows without onAmount, so a suggestion dialog looks as before', () => {
    for (const s of LAB_STATES.filter((x) => x.move)) expect(hasBox(html(s.id, undefined, false))).toBe(false);
  });

  it('sits above the three plan lines, with a labelled decimal field and the coin', () => {
    const h = html('amount-plan');
    expect(h.indexOf('class="amt"')).toBeLessThan(h.indexOf('You put in'));
    expect(h).toMatch(/<label for="([^"]+)" class="amt-label">Amount<\/label>.*<input id="\1"/);
    expect(h).toContain('inputMode="decimal"');
    expect(h).toContain('value="500"');
    expect(h).toContain('<span class="amt-sym">USDC</span>');
    for (const b of ['Half', 'Max', 'Update']) expect(h).toContain(`>${b}</span>`);
    expect(h).toMatch(/type="submit"[^>]*disabled=""/);
  });

  it('never opens on an error: a "max" plan for a little more than the wallet read keeps quiet until the user types', () => {
    const s = lab('plan1');
    const h = renderToStaticMarkup(
      createElement(MoveDialog, {
        ctx: s.move!.ctx, phase: { k: 'plan', plan: { ...MOCK_PLAN_ONE, inAmount: '1250.500042' } }, onApprove: noop, onClose: noop, inline: true, onAmount: noop,
      }),
    );
    expect(h).toContain('value="1250.500042"');
    expect(h).not.toContain('role="alert" class="amt-err');
    expect(h).toMatch(/type="submit"[^>]*disabled=""/);
  });

  it('shows the sentence for too much, and keeps Update off', () => {
    const h = html('amount-error');
    expect(h).toContain('role="alert" class="amt-err field-err">You have 1,735 USDC in Kamino Lend.');
    expect(h).toContain('aria-invalid="true"');
    expect(h).toMatch(/type="submit"[^>]*disabled=""/);
  });

  it('shows with a failed plan, so a different amount can be tried', () => {
    const h = html('amount-failed');
    expect(hasBox(h)).toBe(true);
    expect(h).toContain('loses too much');
    expect(h).toContain('value="5"');
  });

  it('works for a pool share in its LP coin', () => {
    const h = html('amount-lp');
    expect(h).toContain('value="4"');
    expect(h).toContain('<span class="amt-sym">SOL/USDC LP</span>');
  });
});

describe('payback on the money that moves', () => {
  it('scales the holding by the planned amount', () => {
    expect(movingUsd(1734.9, '1735', '500')).toBeCloseTo(499.97, 2);
    expect(movingUsd(1918.48, '10', '4')).toBeCloseTo(767.39, 2);
    expect(movingUsd(1000, '10', '10')).toBe(1000);
  });

  it('falls back to the holding as before when a number is missing', () => {
    expect(movingUsd(null, '10', '4')).toBeNull();
    expect(movingUsd(100, '0', '4')).toBe(100);
    expect(movingUsd(100, '10', '')).toBe(100);
    expect(movingUsd(100, 'x', '4')).toBe(100);
    expect(movingUsd(0, '10', '4')).toBe(0);
  });
});

describe('a new amount', () => {
  it('rebuilds the request with only the amount changed, so approve sends it', () => {
    const c = lab('plan2').move!.ctx;
    const next = withAmount(c, '500');
    expect(next.request).toEqual({ ...c.request, amount: '500' });
    expect(next.holding).toBe(c.holding);
    expect(next.to).toBe(c.to);
    expect(c.request.amount).toBe('max');
  });

  it('the lab samples carry the chosen amount in their request', () => {
    expect(lab('amount-plan').move!.ctx.request.amount).toBe('500');
    expect(lab('amount-lp').move!.ctx.request.amount).toBe('4');
  });
});
