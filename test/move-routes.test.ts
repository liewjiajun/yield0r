// The three move routes, on inputs that are refused before any network call.
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as plan } from '../src/app/api/move/plan/route';
import { POST as send } from '../src/app/api/move/send/route';
import { GET as status } from '../src/app/api/move/status/route';

const post = (url: string, body: string) => new Request(url, { method: 'POST', body, headers: { 'content-type': 'application/json' } });

describe('POST /api/move/plan', () => {
  it('answers 400 only for a body that is not JSON', async () => {
    const r = await plan(post('http://x/api/move/plan', '{nope'));
    expect(r.status).toBe(400);
  });

  it('answers 200 with ok:false and a plain sentence for a bad request', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await plan(post('http://x/api/move/plan', JSON.stringify({ wallet: 'abc', amount: '1' })));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body).toMatchObject({ ok: false, error: 'That is not a valid Solana wallet address.', approvals: 1, transactions: [] });
    const empty = await plan(post('http://x/api/move/plan', 'null'));
    expect(empty.status).toBe(200);
    expect((await empty.json()).ok).toBe(false);
  });
});

describe('POST /api/move/send', () => {
  it('refuses a transaction over 2,000 characters', async () => {
    const r = await send(post('http://x/api/move/send', JSON.stringify({ transaction: 'A'.repeat(2001) })));
    expect(await r.json()).toEqual({ ok: false, error: 'That transaction is too large to be one of ours.' });
  });

  it('refuses a body that is not JSON', async () => {
    expect((await send(post('http://x/api/move/send', 'x'))).status).toBe(400);
  });
});

describe('GET /api/move/status', () => {
  it('refuses something that is not a signature without asking the RPC', async () => {
    const r = await status(new NextRequest('http://x/api/move/status?signature=abc&lastValidBlockHeight=5'));
    expect(await r.json()).toEqual({ status: 'failed', error: 'That is not a transaction signature.' });
  });
});
