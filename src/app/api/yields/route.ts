// GET /api/yields: every venue on the board with its rate, source, time and risk flags.
// Runs at request time. Answers within about 8 s with what is ready; slow measurements arrive on a
// later call and the venue carries a `not-checked` flag until then.
import { connection } from 'next/server';
import { buildYields } from '@/lib/server/venues';

export async function GET() {
  await connection();
  try {
    const body = await buildYields();
    return Response.json(body, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: `The rates could not be put together: ${msg}` }, { status: 500 });
  }
}
