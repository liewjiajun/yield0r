// A move started from a suggestion is unchanged by "Where to?": same title, same three lines, same buttons.
// Each hash is of the markup of a suggestion dialog on /lab, taken before "Where to?" was built.
import { createHash } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LAB_STATES } from '../src/components/lab/labStates';
import { MoveDialog } from '../src/components/move/MoveDialog';

const before: Record<string, string> = {
  'planning': '9a99ac313718f5a5',
  'plan1': '88a381d97c237ecf',
  'plan2': '5c2e11682804fc2d',
  'practice': '35e01f8599bce9f9',
  'planfail': '7deb764f0a702601',
  'requote': '564d340fc7132fc4',
  'wallet': '5eb37ecf9b3e960b',
  'sending': 'f536050060b8529c',
  'landed': '5df672dd5ec7651e',
  'done': '7bef9791b18b11e7',
  'partial': 'c4d7a693a9c93507',
  'failed': '99796f2cd2968f35',
  'rejected': 'ee968c6d5389e808',
  'restake-planning': '30622be73dee2c1c',
  'restake-plan': '0239c9c9bbcb421f',
  'restake-wallet': '419cb2a436585765',
  'restake-sending': 'f492a96b84cc7605',
  'restake-done': '31d1d915f3e2d42d',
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
