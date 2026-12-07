import { listLpPools } from '@/lib/server/lp-pools';
export const dynamic='force-dynamic';
// Discovery on a cold cache can take a few minutes on a hosted function.
export const maxDuration = 300;
export async function GET(){
  try{return Response.json(await listLpPools(),{headers:{'Cache-Control':'no-store'}});}
  catch{return Response.json({error:'Pool data is unavailable. Try again in a minute.'},{status:503,headers:{'Retry-After':'60','Cache-Control':'no-store'}});}
}
