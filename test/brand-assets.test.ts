import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import registry from '../src/lib/registry.json';
import mints from '../src/lib/client/token-logo-mints.json';

const logos = new URL('../public/logos/', import.meta.url);
function checkImage(path: string) {
  const bytes = readFileSync(new URL(path, logos));
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(bytes.readUInt32BE(16)).toBeGreaterThan(0);
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(0);
}

describe('locally served brand marks', () => {
  it('ships a PNG for each wallet named in the empty picker', () => {
    for (const wallet of ['phantom', 'solflare', 'backpack']) checkImage('wallets/' + wallet + '.png');
  });

  it('maps token marks only to known mints with matching files', () => {
    const known = new Set(registry.tokens.map(t => t.mint));
    expect(new Set(mints).size).toBe(mints.length);
    expect(mints).toContain(registry.wsol);
    for (const mint of mints) {
      expect(known.has(mint)).toBe(true);
      checkImage('tokens/' + mint + '.png');
    }
    const files = readdirSync(new URL('tokens/', logos)).filter(f => f.endsWith('.png')).sort();
    expect(files).toEqual(mints.map(mint => mint + '.png').sort());
  });
});
