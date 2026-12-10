import registry from '../registry.json';
import type { LpPool, LpResponse } from '../lp-types';
import { cached, inflight, lastValue } from './cache';
import { gtGet } from './geckoterminal';
import { HttpError } from './http';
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
export const LP_DIRECTORY_KEY='lp:directory:v5';
/** Waited before the second try of the coin searches that failed, so a busy source can recover. */
export const RETRY_PASS_MS=20_000;

/** The answer as kept in the cache: what the route sends, and how many coin searches did not finish. */
export interface LpDirectory { response: LpResponse; incomplete: number; searches: number }

type PageGet = (path: string) => Promise<{ data: unknown[] }>;
const gtPage: PageGet = (path) => gtGet<{ data: unknown[] }>(path, 'low');

/**
 * One coin's pools, pages 1 to 3, from `startPage`. Returns null when the search finished, or the page
 * that failed. A 404 means GeckoTerminal does not list the coin (dynoSOL on 10 Dec 2026): no pools, finished.
 */
async function searchCoin(m: string, startPage: number, byAddress: Map<string, LpPool>, get: PageGet): Promise<number | null> {
  for (let page = startPage; page <= 3; page++) {
    try {
      const raw = await get(`/networks/solana/tokens/${m}/pools?page=${page}`);
      for (const p of parseLpRows(raw, m, Date.now())) {
        const old = byAddress.get(p.address);
        if (!old || (p.tokenA.mint === m && old.buys24h === null)) byAddress.set(p.address, p);
      }
      if (raw.data.length < 20) return null;
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) return null;
      console.warn(`[lp search] ${m} page ${page}: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`);
      return page;
    }
  }
  return null;
}

/**
 * Every tracked coin's pools. The searches that fail get one more try after RETRY_PASS_MS, from the page
 * that failed. Returns the pools and how many searches are still incomplete.
 */
export async function searchAllCoins(mints: string[], get: PageGet = gtPage, waitMs = RETRY_PASS_MS): Promise<{ pools: LpPool[]; incomplete: number }> {
  const byAddress = new Map<string, LpPool>();
  const first = await Promise.all(mints.map((m) => searchCoin(m, 1, byAddress, get)));
  let failed = mints.map((m, i) => [m, first[i]] as const).filter((x): x is readonly [string, number] => x[1] !== null);
  if (failed.length) {
    await new Promise((r) => setTimeout(r, waitMs));
    const again = await Promise.all(failed.map(([m, page]) => searchCoin(m, page, byAddress, get)));
    failed = failed.filter((_, i) => again[i] !== null);
  }
  if (failed.length === mints.length) throw Error('Pool discovery did not return usable data.');
  return { pools: [...byAddress.values()], incomplete: failed.length };
}

async function discover():Promise<LpDirectory>{
  const mints=[...tokens.keys()];
  const found=await searchAllCoins(mints);
  if(found.incomplete && !found.pools.length)throw Error('Pool discovery did not return usable data.');
  const pools=found.pools.sort((a,b)=>(b.tvlUsd??0)-(a.tvlUsd??0));
  const enrich = await Promise.allSettled([enrichLpFees(pools), enrichDlmm(pools)]);
  for (const p of pools) {
    const prov=lpFeeProvenance(p), src=prov?.fee24hUsd ?? prov?.rewardAprPct ?? prov?.poolFeePct;
    if (src) { p.feeSource=src.source; p.feeAt=src.at; p.feeSourceUrl=src.sourceUrl; }
  }
  const n=found.incomplete;
  const warnings = n ? [`${n} coin ${n===1?'search was':'searches were'} incomplete. Other pools can be missing.`] : [];
  if(enrich.some(r=>r.status==='rejected')) warnings.push('Some exchange fee data was unavailable.');
  await Promise.all(pools.filter(p=>p.kind==='full').map(async p=>{p.comparison=await getLpComparison(p);}));
  return {response:{at:new Date().toISOString(),pools,warnings},incomplete:n,searches:mints.length};
}

/**
 * A refresh that finished fewer coin searches than the stored answer does not replace it: the stored
 * answer is kept, with its own time, so the route says it is an older reading.
 */
export function fuller(stored: LpDirectory | undefined, fresh: LpDirectory): LpDirectory {
  if (stored && stored.searches === fresh.searches && fresh.incomplete > stored.incomplete) return stored;
  return fresh;
}

/** Runs a search and keeps whichever of it and the stored answer is fuller. */
export async function refreshLpDirectory(run: () => Promise<LpDirectory> = discover): Promise<LpDirectory> {
  const fresh = await run();
  const kept = fuller(lastValue<LpDirectory>(LP_DIRECTORY_KEY), fresh);
  if (kept !== fresh) console.warn(`[lp search] kept the stored answer: the refresh had ${fresh.incomplete} incomplete searches, the stored one ${kept.incomplete}.`);
  return kept;
}

let retryAfter=0;
export async function listLpPools():Promise<LpResponse>{
  const {response:result}=await cached(LP_DIRECTORY_KEY,TTL,async()=>{
    if(Date.now()<retryAfter)throw Error('Pool refresh is cooling down.');
    try{return await refreshLpDirectory();}catch(e){retryAfter=Date.now()+60000;throw e;}
  },{persist:true,staleWhileRefresh:true});
  return Date.now()-Date.parse(result.at)>TTL ? {...result,warnings:[...result.warnings,'Showing an older reading while checking for new pool data.']} : result;
}

/** The pool list refresh running now, if any. The route waits for it after answering (see api/lps). */
export function lpRefreshRunning(): Promise<unknown> | undefined {
  return inflight(LP_DIRECTORY_KEY);
}
