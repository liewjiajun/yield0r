// POST /api/move/plan: a MoveRequest in, a MovePlan out. Always 200, with ok:false and a plain sentence on failure.
import { buildPlan, failedPlan } from '../../../../lib/server/move/plan';
import type { MoveRequest } from '../../../../lib/types';

export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'The request body is not JSON.' }, { status: 400 });
  }
  if (!body || typeof body !== 'object') return Response.json(failedPlan('The maxx request is empty.'));
  const plan = await buildPlan(body as MoveRequest);
  return Response.json(plan, { headers: { 'cache-control': 'no-store' } });
}
