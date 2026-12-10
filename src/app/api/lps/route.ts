import { after } from 'next/server';
import { listLpPools, lpRefreshRunning } from '@/lib/server/lp-pools';
export const dynamic='force-dynamic';
// Discovery on a cold cache can take a few minutes on a hosted function.
export const maxDuration = 300;
// A hosted function is frozen once it answers, so a refresh started after an older reading was sent
// would stop half way and come back with failed searches. `after` keeps the function open until it ends.
export async function GET(){
  try{
    const body=await listLpPools();
    const running=lpRefreshRunning();
    if(running) after(()=>running.catch(()=>undefined));
    return Response.json(body,{headers:{'Cache-Control':'no-store'}});
  }
  catch{return Response.json({error:'Pool data is unavailable. Try again in a minute.'},{status:503,headers:{'Retry-After':'60','Cache-Control':'no-store'}});}
}
