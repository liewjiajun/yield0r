// A maxx started from a suggestion keeps its markup: same title, same three lines, same buttons.
// Each hash is of the markup of a suggestion dialog on /lab. The hashes were retaken on 10 Dec 2026 for
// round 12. What changed on screen, per state family:
// - every state: the title says "Maxx" where it said "Move".
// - plan1, rejected, restake-plan: the "Caution" word next to the Details button is gone.
// - plan2, practice, requote: the always shown danger line (X, the USDS price sentence and its source) and
//   the "Higher risk" word next to Details are gone.
// - practice: its line ends "Connect the wallet to maxx it." in place of "to make this move.".
// - wallet, restake-wallet: "Maxxing ... to" and "Approve the maxx in your wallet." in place of the move words.
// - sending, landed, partial, restake-sending: "Maxxing ... to" in place of "Moving ... to".
// - failed: the sample error says "The maxx did not land.".
// - done, restake-done: the wojak and its caption "ahhh im yieldinggggg" above the done line, which now opens
//   "Yieldmaxxed. Your <amount> moved to <place> and you got at least"; its numbers and Solscan link are unchanged.
// - planning, planfail, restake-planning: the title only.
import { createHash } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LAB_STATES } from '../src/components/lab/labStates';
import { MoveDialog } from '../src/components/move/MoveDialog';

const before: Record<string, string> = {
  'planning': 'c1fa83fdf362a90a',
  'plan1': '5ca9bca51a2195f9',
  'plan2': 'e0c2ef9cf387d342',
  'practice': '3aa96cf67e2e116f',
  'planfail': '42ecc3e85fdfe3e9',
  'requote': '98cf8520127542e6',
  'wallet': 'f0df034a60802628',
  'sending': '347ed76f14613596',
  'landed': '149444de297102dd',
  'done': 'fcf57a9c57800cf9',
  'partial': 'd14fc7f8b3e9f126',
  'failed': 'c07cc4f7c1a9a616',
  'rejected': '88fc184342baf5bd',
  'restake-planning': '53cafe64bc549cce',
  'restake-plan': 'af8e6fbb397ab31b',
  'restake-wallet': '85c10643378d2254',
  'restake-sending': 'd3c1d77b8e415c67',
  'restake-done': '6c3224be4db98422',
};
const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const render = (id: string) => {
  const s = LAB_STATES.find((x) => x.id === id)!;
  return renderToStaticMarkup(createElement(MoveDialog, { ctx: s.move!.ctx, phase: s.move!.phase, onApprove: () => undefined, onClose: () => undefined, inline: true, sample: true }));
};
// Tooltip ids come from useId and shift with the tree; everything else must match exactly.
const ids = (html: string) => html.replace(/_R_[a-z0-9]+_|«[a-z0-9]+»|:r[a-z0-9]+:/g, 'ID');

describe('a move from a suggestion looks exactly as before', () => {
  it('covers every suggestion state', () => {
    expect(Object.keys(before).length).toBe(18);
    for (const id of Object.keys(before)) expect(LAB_STATES.find((x) => x.id === id)?.move?.ctx.suggestion, id).toBeTruthy();
  });
  for (const id of Object.keys(before)) {
    it(id, () => {
      expect(hash(ids(render(id)))).toBe(before[id]);
    });
  }
});
