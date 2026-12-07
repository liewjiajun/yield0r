import type { LpPool } from '../lp-types';
import { getJson } from './http';
const endpoint = 'https://dlmm.datapi.meteora.ag/pools';
interface Row { address?:string; token_x?:{address?:string};token_y?:{address?:string}; fees?:{'24h'?:number};has_farm?:boolean;farm_apr?:number;pool_config?:{bin_step?:number};is_blacklisted?:boolean; }
export function addDlmmFees(p:LpPool,row:Row,at:string):boolean {
  const a=row.token_x?.address,b=row.token_y?.address;
  if(p.dex!=='Meteora' || row.address!==p.address || !((p.tokenA.mint===a && p.tokenB.mint===b)||(p.tokenA.mint===b && p.tokenB.mint===a)) || row.is_blacklisted!==false || !(Number(row.pool_config?.bin_step)>0)) return false;
  p.kind='concentrated';
  const fees=row.fees?.['24h']; if(typeof fees==='number' && Number.isFinite(fees) && fees>=0) p.fee24hUsd=fees;
  if(row.has_farm===false && row.farm_apr===0)p.rewardAprPct=0;
  p.feeSource='Meteora DLMM API';p.feeSourceUrl=endpoint;p.feeAt=at;return true;
}
export async function enrichDlmm(pools:LpPool[]){
  const items=new Map(pools.filter(p=>p.dex==='Meteora').map(p=>[p.address,p]));if(!items.size)return;
  const res=await getJson<{data:Row[]}>(endpoint+'?page_size=100',{timeoutMs:7000,retries:0});
  for(const row of res.data ?? []){const p=items.get(row.address??'');if(p)addDlmmFees(p,row,new Date().toISOString());}
}
