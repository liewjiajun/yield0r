// GET /api/move/status?signature=...&lastValidBlockHeight=...: confirmed, failed with the reason, or pending.
import type { NextRequest } from 'next/server';
import { getConnection } from '../../../../lib/server/rpc';
import { txStatus } from '../../../../lib/server/move/send';
import type { StatusResponse } from '../../../../lib/types';

export async function GET(request: NextRequest): Promise<Response> {
  const q = request.nextUrl.searchParams;
  const signature = q.get('signature') ?? '';
  const h = Number(q.get('lastValidBlockHeight'));
  const lastValidBlockHeight = q.has('lastValidBlockHeight') && Number.isInteger(h) && h > 0 ? h : null;
  let res: StatusResponse;
  try {
    res = await txStatus(signature, lastValidBlockHeight, getConnection());
  } catch {
    // The RPC could not be asked. The transaction may still land, so it stays pending.
    res = { status: 'pending' };
  }
  return Response.json(res, { headers: { 'cache-control': 'no-store' } });
}
