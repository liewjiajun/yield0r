import { expect, it } from 'vitest';
import fixture from './fixtures/gt-token-pools-sol.json';
import { parseLpRows } from '../src/lib/server/lp-pools';
const SOL='So11111111111111111111111111111111111111112';
const now=Date.UTC(2026,11,4);
it('excludes unknown counterparties despite high reported reserves',()=>{
 const out=parseLpRows(fixture,SOL,now);
 expect(out.length).toBe(5);expect(out.every(p=>p.tokenA.symbol==='SOL' && p.tokenB.symbol==='USDC')).toBe(true);
 expect(out.every(p=>p.at===new Date(now).toISOString() && p.rewardAprPct===null)).toBe(true);
});
it('requires an exact address, an eligible creation date and enough liquidity',()=>{
 const good=fixture.data[2]; const data=[{...good,id:'solana_wrong'},{...good,attributes:{...good.attributes,pool_created_at:'2026-12-01T00:00:00Z'}},{...good,attributes:{...good.attributes,reserve_in_usd:'500'}}];
 expect(parseLpRows({data},SOL,now)).toEqual([]);
});
it('does not invent base coin activity for a quote-oriented request',()=>{
 const out=parseLpRows({data:[fixture.data[2]]},'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',now);
 expect(out).toHaveLength(1);expect(out[0].buys24h).toBeNull();expect(out[0].priceChange24hPct).toBeNull();
});
