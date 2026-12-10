import type { LpPool } from '../lp-types';
import { getJson } from './http';
const endpoint = 'https://dlmm.datapi.meteora.ag/pools';
interface Row { address?:string; token_x?:{address?:string};token_y?:{address?:string}; fees?:{'24h'?:number};has_farm?:boolean;farm_apr?:number;pool_config?:{bin_step?:number};is_blacklisted?:boolean; }
export type DlmmGet = (url: string) => Promise<unknown>;
const dlmmGet: DlmmGet = (url) => getJson(url, { timeoutMs: 7000, retries: 0 });
export function addDlmmFees(p:LpPool,row:Row,at:string):boolean {
  const a=row.token_x?.address,b=row.token_y?.address;
  if(p.dex!=='Meteora' || row.address!==p.address || !((p.tokenA.mint===a && p.tokenB.mint===b)||(p.tokenA.mint===b && p.tokenB.mint===a)) || row.is_blacklisted!==false || !(Number(row.pool_config?.bin_step)>0)) return false;
  p.kind='concentrated';
  const fees=row.fees?.['24h']; if(typeof fees==='number' && Number.isFinite(fees) && fees>=0) p.fee24hUsd=fees;
  if(row.has_farm===false && row.farm_apr===0)p.rewardAprPct=0;
  p.feeSource='Meteora DLMM API';p.feeSourceUrl=endpoint;p.feeAt=at;return true;
}
/** Lookups of single pools run at most this many at a time. */
export const DLMM_LOOKUPS_AT_ONCE = 4;
/**
 * Meteora's DLMM pools, marked concentrated with their 24 hour fees. The first page of Meteora's list holds
 * only its biggest 100 pools, so on 10 Dec 2026 nine of our thirteen Meteora pools were missed there and
 * stayed "other", and their pool links opened the wrong kind of page. Every pool the list missed is now
 * looked up by its own address. A 404 means it is not a DLMM pool (a DAMM pool), so it stays "other".
 */
export async function enrichDlmm(pools:LpPool[], get: DlmmGet = dlmmGet){
  const items=new Map(pools.filter(p=>p.dex==='Meteora').map(p=>[p.address,p]));if(!items.size)return;
  const at=()=>new Date().toISOString();
  try {
    const res=await get(endpoint+'?page_size=100') as {data?:Row[]};
    for(const row of res?.data ?? []){const p=items.get(row.address??'');if(p && addDlmmFees(p,row,at()))items.delete(p.address);}
  } catch { /* the single lookups below still run */ }
  const rest=[...items.values()];
  for(let i=0;i<rest.length;i+=DLMM_LOOKUPS_AT_ONCE){
    await Promise.all(rest.slice(i,i+DLMM_LOOKUPS_AT_ONCE).map(async p=>{
      try { addDlmmFees(p, await get(`${endpoint}/${p.address}`) as Row, at()); }
      catch { /* A 404 is a DAMM pool; any other failure is unknown this time. Either way the pool stays "other". */ }
    }));
  }
}
