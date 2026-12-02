// GET /api/portfolio?address=<wallet>: what the wallet holds, what it earns, and better places for it.
// 400 with {error} in plain words when the address is missing or not a Solana address.
import type { NextRequest } from 'next/server';
import { addressError, buildPortfolio } from '@/lib/server/portfolio';

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get('address');
  const bad = addressError(address);
  if (bad) return Response.json({ error: bad }, { status: 400 });
  try {
    const body = await buildPortfolio(address!.trim());
    return Response.json(body, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: `This wallet could not be read just now: ${msg}` }, { status: 502 });
  }
}
