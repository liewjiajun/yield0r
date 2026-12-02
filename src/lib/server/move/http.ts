// JSON calls to the protocol APIs used by the move engine. A timeout, and a retry when busy.

export const JUP_BASE = 'https://lite-api.jup.ag';
export const KAMINO_BASE = 'https://api.kamino.finance';

/** A protocol answered with an error. `code` is the protocol's own error code when it gave one. */
export class ApiError extends Error {
  constructor(public status: number, public where: string, public code: string | null, public detail: string) {
    super(`${where} answered ${status}${code ? ` ${code}` : ''}${detail ? `: ${detail.slice(0, 200)}` : ''}`);
    this.name = 'ApiError';
  }
}

/** An error whose message is already a plain sentence for the user. */
export class PlainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlainError';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function where(url: string): string {
  try {
    const u = new URL(url);
    return u.host + u.pathname;
  } catch {
    return url.slice(0, 80);
  }
}

export interface CallOptions {
  body?: unknown;            // sent as JSON with POST when present
  timeoutMs?: number;
  retries?: number;          // extra tries after 429 or 5xx, default 3
}

export async function callJson<T>(url: string, opts: CallOptions = {}): Promise<T> {
  const { body, timeoutMs = 15_000, retries = 3 } = opts;
  let lastError: unknown;
  for (let i = 0; i <= retries; i++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
      });
    } catch (e) {
      lastError = e;
      if (i < retries) { await sleep(800 * (i + 1)); continue; }
      throw new ApiError(0, where(url), null, e instanceof Error ? e.message : String(e));
    }
    const text = await res.text();
    if (res.ok) {
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new ApiError(res.status, where(url), null, 'the answer was not JSON');
      }
    }
    let code: string | null = null;
    let detail = text;
    try {
      const j = JSON.parse(text) as { code?: unknown; message?: unknown; error?: unknown };
      if (typeof j.code === 'string') code = j.code;
      if (typeof j.message === 'string') detail = j.message;
      else if (typeof j.error === 'string') detail = j.error;
    } catch {
      // keep the raw text
    }
    lastError = new ApiError(res.status, where(url), code, detail);
    if ((res.status === 429 || res.status >= 500) && i < retries) {
      const ra = Number(res.headers.get('retry-after'));
      await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 10_000) : 1200 * Math.pow(2, i));
      continue;
    }
    throw lastError;
  }
  throw lastError;
}
