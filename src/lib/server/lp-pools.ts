import registry from '../registry.json';
import type { LpPool, LpResponse } from '../lp-types';
import { cached } from './cache';
import { gtGet } from './geckoterminal';
import { getLpComparison } from './lp-history';
import { enrichLpFees, lpFeeProvenance } from './lp-fees';
import { enrichDlmm } from './lp-meteora';
import { isPoolAddress } from './lp-candles';

const tokens = new Map(registry.tokens.map(t => [t.mint,t.symbol]));
const dexes: Record<string, [string,LpPool['kind']]> = {
  'orca':['Orca','other'], 'meteora':['Meteora','other'], 'raydium':['Raydium','other'],
  'raydium-cpmm':['Raydium CPMM','other'], 'raydium-clmm':['Raydium CLMM','concentrated'],
  'meteora-damm-v2':['Meteora DAMM v2','other'], 'meteora-dlmm-pro':['Meteora DLMM Pro','concentrated'],
  'pancakeswap-v3-solana':['PancakeSwap v3','concentrated'], 'saros-dlmm':['Saros DLMM','concentrated'],
  'saros-amm':['Saros AMM','other'], 'fluxbeam':['FluxBeam','other'], 'pumpswap':['PumpSwap','other'],
  'byreal':['Byreal','other'], 'defituna':['DefiTuna','other'],
};
const obj = (x:unknown): Record<string,unknown> => typeof x === 'object' && x !== null ? x as Record<string,unknown> : {};
const number = (x:unknown, negative=false) => {
  if (typeof x !== 'number' && (typeof x !== 'string' || !x.trim())) return null;
  const n = Number(x); return Number.isFinite(n) && (negative || n>=0) ? n : null;
};
const count = (x:unknown) => { const n=number(x); return n!==null && Number.isSafeInteger(n) ? n : null; };
const relation = (r:Record<string,unknown>,key:string) => obj(obj(r[key]).data).id;
const mint = (id:unknown) => typeof id==='string' && id.startsWith('solana_') ? id.slice(7) : '';
export function parseLpRows(raw:unknown, queryMint:string, now:number): LpPool[] {
  const rows = obj(raw).data; if(!Array.isArray(rows)) throw Error('Pool list unavailable.');
  const out:LpPool[]=[];
  for(const row of rows){
    const x=obj(row), a=obj(x.attributes), rel=obj(x.relationships), address=a.address, id=relation(rel,'dex');
    const base=mint(relation(rel,'base_token')),quote=mint(relation(rel,'quote_token'));
    const sa=tokens.get(base),sb=tokens.get(quote), created=Date.parse(String(a.pool_created_at)),tvl=number(a.reserve_in_usd);
    if(typeof address!=='string' || !isPoolAddress(address) || x.id!=='solana_'+address || x.type!=='pool' || typeof id!=='string' || !Object.hasOwn(dexes,id) || !sa || !sb || base===quote || (base!==queryMint && quote!==queryMint) || !Number.isFinite(created) || now-created<=7*86400000 || tvl===null || tvl<100000) continue;
    const [dex,kind]=dexes[id],vol=obj(a.volume_usd),tx=obj(obj(a.transactions).h24), oriented=queryMint===base;
    out.push({address,dex,kind,tokenA:{mint:base,symbol:sa},tokenB:{mint:quote,symbol:sb},tvlUsd:tvl,volume24hUsd:number(vol.h24),volume1hUsd:number(vol.h1),fee24hUsd:null,rewardAprPct:null,poolFeePct:null,tokenAPriceUsd:number(a.base_token_price_usd),tokenBPriceUsd:number(a.quote_token_price_usd),priceChange24hPct:oriented?number(obj(a.price_change_percentage).h24,true):null,buys24h:oriented?count(tx.buys):null,sells24h:oriented?count(tx.sells):null,buyers24h:oriented?count(tx.buyers):null,sellers24h:oriented?count(tx.sellers):null,createdAt:new Date(created).toISOString(),at:new Date(now).toISOString(),source:'GeckoTerminal pool data via CoinGecko API',sourceUrl:'https://www.geckoterminal.com/solana/pools/'+address,comparison:null});
  }
  return out;
}
const TTL=30*60000;
async function discover():Promise<LpResponse>{
  const byAddress=new Map<string,LpPool>(); let errors=0,good=0;
  // One discovery pass across all tracked mints. Pages are bounded and requests share the global limiter.
  await Promise.all([...tokens.keys()].map(async m=>{
    for(let page=1;page<=3;page++){
      try {
        const raw=await gtGet<{data:unknown[]}>(`/networks/solana/tokens/${m}/pools?page=${page}`,'low');
        const pools=parseLpRows(raw,m,Date.now()); good++;
        for(const p of pools){const old=byAddress.get(p.address);if(!old || (p.tokenA.mint===m && old.buys24h===null))byAddress.set(p.address,p);}
        if(raw.data.length<20) break;
      } catch {errors++;break;}
    }
  }));
  if(!good || (errors && !byAddress.size))throw Error('Pool discovery did not return usable data.');
  const pools=[...byAddress.values()].sort((a,b)=>(b.tvlUsd??0)-(a.tvlUsd??0));
  const enrich = await Promise.allSettled([enrichLpFees(pools), enrichDlmm(pools)]);
  for (const p of pools) {
    const prov=lpFeeProvenance(p), src=prov?.fee24hUsd ?? prov?.rewardAprPct ?? prov?.poolFeePct;
    if (src) { p.feeSource=src.source; p.feeAt=src.at; p.feeSourceUrl=src.sourceUrl; }
  }
  const warnings = errors ? [String(errors)+' coin searches were incomplete. Other pools can be missing.'] : [];
  if(enrich.some(r=>r.status==='rejected')) warnings.push('Some exchange fee data was unavailable.');
  await Promise.all(pools.filter(p=>p.kind==='full').map(async p=>{p.comparison=await getLpComparison(p);}));
  return {at:new Date().toISOString(),pools,warnings};
}
let retryAfter=0;
export async function listLpPools():Promise<LpResponse>{
  const result=await cached('lp:directory:v3',TTL,async()=>{
    if(Date.now()<retryAfter)throw Error('Pool refresh is cooling down.');
    try{return await discover();}catch(e){retryAfter=Date.now()+60000;throw e;}
  },{persist:true,staleWhileRefresh:true});
  return Date.now()-Date.parse(result.at)>TTL ? {...result,warnings:[...result.warnings,'Showing an older reading while checking for new pool data.']} : result;
}
