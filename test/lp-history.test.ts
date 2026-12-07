import { describe, it, expect } from 'vitest';
import { modelFullRange } from '../src/lib/server/lp-history';
const end = Date.UTC(2026,11,4), hour = 3_600_000, first = end - 720 * hour;
const a = [{t:first,v:2},{t:end,v:8}], b = [{t:first,v:1},{t:end,v:1}];
describe('LP model price effect, not realised returns', () => {
  it('gives minus 20 percent for a fourfold relative price change in either direction', () => {
    expect(modelFullRange(a,b,end)?.priceEffectPct).toBeCloseTo(-20,9);
    expect(modelFullRange(b,a,end)?.priceEffectPct).toBeCloseTo(-20,9);
  });
  it('reports measured zero when relative prices do not change', () => {
    expect(modelFullRange(a,a,end)?.priceEffectPct).toBe(0);
  });
  it('uses actual dates without extrapolating from short or stale histories', () => {
    expect(modelFullRange(a,b,end)?.startAt).toBe(new Date(first).toISOString());
    expect(modelFullRange(a.slice(1),b,end)).toBeNull();
    expect(modelFullRange(a,b,end+12*hour)).toBeNull();
    expect(modelFullRange(a,b.map(p => ({...p,t:p.t-hour})),end)).toBeNull();
  });
  it('ignores invalid observations and future prices', () => {
    expect(modelFullRange(a,b.map(p=>({...p,v:0})),end)).toBeNull();
    expect(modelFullRange(a,b.map(p=>({...p,v:Infinity})),end)).toBeNull();
    expect(modelFullRange([...a,{t:end+hour,v:1000}],b,end)?.priceEffectPct).toBeCloseTo(-20,9);
  });
});
