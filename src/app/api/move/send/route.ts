// POST /api/move/send: relay a transaction the wallet has signed. The server never signs anything.
import { getConnection } from '../../../../lib/server/rpc';
import { sendSigned } from '../../../../lib/server/move/send';
import type { SendRequest } from '../../../../lib/types';

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'The request body is not JSON.' }, { status: 400 });
  }
  const res = await sendSigned(body as SendRequest, getConnection());
  return Response.json(res, { headers: { 'cache-control': 'no-store' } });
}
