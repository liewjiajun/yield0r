// Small JSON fetcher for outside sources: a timeout, and one retry when the source is busy.

export interface GetJsonOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  retries?: number;              // extra tries after a 429 or 5xx answer, default 1
  retryWaitMs?: number;          // wait before a retry when the source gives no Retry-After, default 1500
  method?: 'GET' | 'POST';
  body?: unknown;
}

export class HttpError extends Error {
  constructor(public status: number, public url: string, public bodyText: string) {
    super(`HTTP ${status} from ${shortUrl(url)}${bodyText ? `: ${bodyText.slice(0, 160)}` : ''}`);
    this.name = 'HttpError';
  }
}

/** The host and path only, so error messages never carry a key or a long query. */
export function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.host + u.pathname;
  } catch {
    return url.slice(0, 80);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Priority = 'high' | 'low';

/**
 * Runs calls to one source one at a time, at least `spacingMs` apart.
 * 'high' calls (a person is waiting) go ahead of 'low' ones (background measurements).
 */
export function makeLimiter(spacingMs: () => number) {
  const high: (() => Promise<void>)[] = [];
  const low: (() => Promise<void>)[] = [];
  let running = false;
  let lastAt = 0;
  const pump = async () => {
    if (running) return;
    running = true;
    try {
      for (;;) {
        const job = high.shift() ?? low.shift();
        if (!job) break;
        const wait = lastAt + spacingMs() - Date.now();
        if (wait > 0) await sleep(wait);
        lastAt = Date.now();
        await job();
        lastAt = Date.now();
      }
    } finally {
      running = false;
    }
  };
  return function schedule<T>(fn: () => Promise<T>, priority: Priority = 'high'): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const job = () => fn().then(resolve, reject);
      (priority === 'high' ? high : low).push(job);
      void pump();
    });
  };
}

function retryAfterMs(res: Response, fallback: number): number {
  const raw = res.headers.get('retry-after');
  const s = raw === null ? NaN : Number(raw);
  if (Number.isFinite(s) && s >= 0) return Math.min(s * 1000, 30_000);
  return fallback;
}

export async function getJson<T = unknown>(url: string, opts: GetJsonOptions = {}): Promise<T> {
  const { timeoutMs = 10_000, headers = {}, retries = 1, retryWaitMs = 1500, method = 'GET', body } = opts;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: { accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
      });
    } catch (e) {
      // A timeout or a dropped connection: try again once, then give up.
      lastError = e;
      if (attempt < retries) {
        await sleep(retryWaitMs);
        continue;
      }
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`Could not reach ${shortUrl(url)}: ${msg}`);
    }
    if (res.ok) return (await res.json()) as T;
    const text = await res.text().catch(() => '');
    lastError = new HttpError(res.status, url, text);
    const busy = res.status === 429 || res.status >= 500;
    if (busy && attempt < retries) {
      await sleep(retryAfterMs(res, retryWaitMs));
      continue;
    }
    throw lastError;
  }
  throw lastError;
}
