// A move started from a suggestion keeps its markup: same title, same three lines, same buttons.
// Each hash is of the markup of a suggestion dialog on /lab. The hashes were retaken on 10 Dec 2026 for
// round 11, when the title lost its rates and the practice words were cut to one line.
import { createHash } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LAB_STATES } from '../src/components/lab/labStates';
import { MoveDialog } from '../src/components/move/MoveDialog';

const before: Record<string, string> = {
  'planning': 'dcffca53ee60a185',
  'plan1': '551d66acc2a39847',
  'plan2': '42a5c434ecefbba8',
  'practice': 'ec0a40dd62e0f15e',
  'planfail': '407b92e84136b20a',
  'requote': '0bc193e0a6114b51',
  'wallet': '7ee9658cf5eb33bc',
  'sending': 'f24d10194c8934f6',
  'landed': '00f20d5d7dc90d07',
  'done': '5f65d167d06a93db',
  'partial': '292c2ae1c6888830',
  'failed': 'ca4fd2b04cfc2118',
  'rejected': '9d6d280b1ca7f40b',
  'restake-planning': 'a6c27d7f29d8e2ea',
  'restake-plan': '8515ae9753cf76ae',
  'restake-wallet': '995d7f78f119179d',
  'restake-sending': '7f27982a49bfa76b',
  'restake-done': 'dc6bbfda1d17e857',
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
