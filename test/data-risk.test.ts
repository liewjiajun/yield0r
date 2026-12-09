import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePools, type PoolRow } from '../src/lib/server/geckoterminal';
import { regToken } from '../src/lib/server/prices';
import {
  freezeFlag, lstDipFlag, money, pegFlag, rateAboveMeanFlag, realPoolsUsd, rewardShareFlag, smallPoolFlag, thinExitFlag,
} from '../src/lib/server/risk';
import type { Rate, RiskFlag } from '../src/lib/types';

const rate = (apy: number, rewardApy: number): Rate => ({ apy, baseApy: apy - rewardApy, rewardApy, apy30dMean: null, method: 'protocol', source: 'Test', at: '' });

/** Every flag is one sentence with a digit in it, a source, and no long dash. */
function sentence(f: RiskFlag | null) {
  expect(f).not.toBeNull();
  expect(f!.text).toMatch(/^[A-Z$0-9].*\.$/);
  expect(f!.text).toMatch(/\d/);
  expect(f!.text).not.toMatch(/[\u2013\u2014]/);
  expect(f!.text.split(/\.\s/).length).toBe(1);
  expect(f!.source.length).toBeGreaterThan(0);
}

describe('reward-share', () => {
  it('fires above 30% only', () => {
    expect(rewardShareFlag(rate(10, 3))).toBeNull();
    const f = rewardShareFlag(rate(10, 3.01));
    sentence(f);
    expect(f!.level).toBe('caution');
    expect(f!.value).toBeCloseTo(30.1, 6);
    expect(rewardShareFlag(rate(0, 0))).toBeNull();
  });
});

describe('rate-above-mean', () => {
  it('needs both 1.5 times and 1 point', () => {
    expect(rateAboveMeanFlag(3, 2)).toBeNull();             // exactly 1.5x
    expect(rateAboveMeanFlag(3.01, 2)).not.toBeNull();      // over 1.5x and 1.01 points
    expect(rateAboveMeanFlag(1.6, 1)).toBeNull();           // 1.6x but only 0.6 points
    expect(rateAboveMeanFlag(5, null)).toBeNull();
    const f = rateAboveMeanFlag(9.37, 4.5);
    sentence(f);
    expect(f!.level).toBe('caution');
    expect(f!.text).toContain('9.37%');
    expect(f!.text).toContain('4.50%');
  });
});

describe('small-pool', () => {
  it('caution under $5M, danger under $1M', () => {
    expect(smallPoolFlag(5_000_000, 'T')).toBeNull();
    expect(smallPoolFlag(4_999_999, 'T')!.level).toBe('caution');
    expect(smallPoolFlag(1_000_000, 'T')!.level).toBe('caution');
    expect(smallPoolFlag(999_999, 'T')!.level).toBe('danger');
    expect(smallPoolFlag(null, 'T')).toBeNull();
    sentence(smallPoolFlag(2_754_406, 'T'));
    expect(smallPoolFlag(2_754_406, 'T')!.text).toContain('$2.8M');
  });
});

describe('peg-low', () => {
  it('always shown, caution under $0.995, danger under $0.98', () => {
    expect(pegFlag('USDC', 0.9992).level).toBe('info');
    expect(pegFlag('USDC', 0.995).level).toBe('info');
    expect(pegFlag('USDC', 0.9949).level).toBe('caution');
    expect(pegFlag('USDC', 0.98).level).toBe('caution');
    expect(pegFlag('USDC', 0.9799).level).toBe('danger');
    expect(pegFlag('USDC', 0.9992).text).toBe('The lowest price of USDC in the last 30 days was $0.9992.');
    sentence(pegFlag('USDC', 0.9992));
  });
  it('says not checked when the history is missing', () => {
    expect(pegFlag('USDC', undefined).code).toBe('not-checked');
    expect(pegFlag('USDC', null).code).toBe('not-checked');
  });
});

describe('lst-dip', () => {
  it('always shown, caution over 1%, danger over 2%', () => {
    expect(lstDipFlag('JitoSOL', 0.5).level).toBe('info');
    expect(lstDipFlag('JitoSOL', 0.69).level).toBe('info');
    expect(lstDipFlag('JitoSOL', 0.9).level).toBe('info');
    expect(lstDipFlag('JitoSOL', 1).level).toBe('info');
    expect(lstDipFlag('JitoSOL', 1.01).level).toBe('caution');
    expect(lstDipFlag('JitoSOL', 1.1).level).toBe('caution');
    expect(lstDipFlag('JitoSOL', 2.1).level).toBe('danger');
    expect(lstDipFlag('JitoSOL', 2).level).toBe('caution');
    expect(lstDipFlag('JitoSOL', 2.01).level).toBe('danger');
    sentence(lstDipFlag('JitoSOL', 0.16));
    expect(lstDipFlag('JitoSOL', undefined).code).toBe('not-checked');
    const empty = lstDipFlag('dSOL', null, 0);
    expect(empty.code).toBe('not-checked');
    sentence(empty);
    expect(empty.text).toContain('returned 0 hourly prices');
  });
});

describe('thin-exit and the fake pool trap', () => {
  const isReg = (m: string) => regToken(m) !== undefined;
  const now = Date.parse('2026-12-02T18:00:00Z');

  it('ignores the one day old MONERO / SOL pool in the SOL fixture', () => {
    const pools = parsePools(JSON.parse(readFileSync(new URL('./fixtures/gt-token-pools-sol.json', import.meta.url), 'utf8')));
    const all = pools.reduce((s, p) => s + (p.reserveUsd ?? 0), 0);
    const real = realPoolsUsd(pools, isReg, now);
    expect(all).toBeGreaterThan(2e9);
    expect(real.usd).toBeLessThan(all - 2e9);
    expect(pools.filter((p) => p.name === 'MONERO / SOL').length).toBeGreaterThan(0);
  });

  it('counts a pool only when both coins are tracked and it is over 7 days old', () => {
    const base: PoolRow = { address: 'p', name: 'x', reserveUsd: 100, volume24hUsd: 0, createdAt: '2026-11-01T00:00:00Z',
      baseMint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', quoteMint: 'So11111111111111111111111111111111111111112' };
    expect(realPoolsUsd([base], isReg, now).usd).toBe(100);
    expect(realPoolsUsd([{ ...base, baseMint: 'ENN6skdFnsBefgFARCK7AhncBezy6RxHkduqkEGCJnKv' }], isReg, now).usd).toBe(0);
    expect(realPoolsUsd([{ ...base, createdAt: '2026-11-26T18:00:01Z' }], isReg, now).usd).toBe(0);
    expect(realPoolsUsd([{ ...base, createdAt: '2026-11-25T17:59:59Z' }], isReg, now).usd).toBe(100);
    expect(realPoolsUsd([{ ...base, createdAt: null }], isReg, now).usd).toBe(0);
  });

  it('always shown for staking coins and only ever info for them; caution under $1M for other coins', () => {
    expect(thinExitFlag('JitoSOL', 31_700_000, true)!.level).toBe('info');
    expect(thinExitFlag('JitoSOL', 31_700_000, true)!.text).toContain('$31.7M');
    expect(thinExitFlag('USDC', 31_700_000, false)).toBeNull();
    expect(thinExitFlag('USDC', 999_999, false)!.level).toBe('caution');
    expect(thinExitFlag('JitoSOL', 1_000_000, true)!.level).toBe('info');
    const thinStake = thinExitFlag('vSOL', 13_000, true)!;
    expect(thinStake.level).toBe('info');
    expect(thinStake.code).toBe('thin-exit');
    expect(thinStake.value).toBe(13_000);
    expect(thinStake.text).toContain('$13,000');
    sentence(thinStake);
    expect(thinExitFlag('USDS', 13_000, false)!.level).toBe('caution');
    expect(thinExitFlag('USDS', null, false)).toBeNull();
    expect(thinExitFlag('JitoSOL', undefined, true)!.code).toBe('not-checked');
    sentence(thinExitFlag('JitoSOL', 31_700_000, true));
  });
});

describe('can-freeze', () => {
  it('fires only when the issuer holds a freeze key', () => {
    expect(freezeFlag('JitoSOL', false, 36.5)).toBeNull();
    expect(freezeFlag('USDC', null, 10)).toBeNull();
    const f = freezeFlag('USDC', true, 41.25);
    sentence(f);
    expect(f!.level).toBe('info');
    expect(f!.text).toContain('41.3%');
  });
});

describe('money', () => {
  it('writes sizes in plain short form', () => {
    expect(money(31_700_000)).toBe('$31.7M');
    expect(money(2_319_663_986)).toBe('$2.3B');
    expect(money(950_000)).toBe('$950,000');
  });
});
