// In-memory cache shared by every request in one server process.
// One fetch at a time per key: callers that arrive while it runs share the same promise.
// When a refresh fails and an older value exists, the older value is served and the error is kept.
// `persisted` keys also keep a copy under .cache/ (ignored by git), so a restart does not refetch.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface Entry<T> {
  value?: T;
  has: boolean;
  at: number;                    // ms when the value was stored
  exp: number;                   // ms when it should be refreshed
  inflight?: Promise<T>;
  lastError?: string;
  failedAt?: number;             // ms of the last failed refresh, so a failing source is not hammered
}

const RETRY_AFTER_FAIL_MS = 60_000;

const store = new Map<string, Entry<unknown>>();

export interface CachedMeta {
  stale: boolean;                // true when the value is older than its ttl because a refresh failed
  at: number | null;
  error: string | null;
}

function entry<T>(key: string): Entry<T> {
  let e = store.get(key) as Entry<T> | undefined;
  if (!e) {
    e = { has: false, at: 0, exp: 0 };
    store.set(key, e as Entry<unknown>);
  }
  return e;
}

const persistedKeys = new Set<string>();
let backgroundOff = false;

/** Tests turn background fetching off so that reading the cache never reaches the network. */
export function setBackgroundFetch(on: boolean): void {
  backgroundOff = !on;
}

export function cacheDir(): string {
  // Hosted functions (Vercel) can only write under /tmp.
  return process.env.YIELD0R_CACHE_DIR || (process.env.VERCEL ? '/tmp/yield0r-cache' : join(process.cwd(), '.cache'));
}

function diskPath(key: string): string {
  return join(cacheDir(), key.replace(/[^A-Za-z0-9._-]+/g, '_') + '.json');
}

function loadFromDisk<T>(key: string, ttlMs: number): void {
  const e = entry<T>(key);
  if (e.has || persistedKeys.has(key)) return;
  persistedKeys.add(key);
  try {
    const saved = JSON.parse(readFileSync(diskPath(key), 'utf8')) as { at: number; value: T };
    if (typeof saved.at === 'number' && saved.value !== undefined) prime(key, saved.value, ttlMs, saved.at);
  } catch {
    // No copy on disk yet, or an unreadable one: fetch as normal.
  }
}

function saveToDisk(key: string, at: number, value: unknown): void {
  try {
    mkdirSync(cacheDir(), { recursive: true });
    writeFileSync(diskPath(key), JSON.stringify({ at, value }));
  } catch {
    // A read-only disk only costs a refetch after a restart.
  }
}

function refresh<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const e = entry<T>(key);
  if (e.inflight) return e.inflight;
  const p = (async () => {
    try {
      const value = await fn();
      e.value = value;
      e.has = true;
      e.at = Date.now();
      e.exp = e.at + ttlMs;
      e.lastError = undefined;
      if (persistedKeys.has(key)) saveToDisk(key, e.at, value);
      return value;
    } catch (err) {
      e.lastError = err instanceof Error ? err.message : String(err);
      e.failedAt = Date.now();
      if (e.has) return e.value as T;
      throw err;
    } finally {
      e.inflight = undefined;
    }
  })();
  e.inflight = p;
  return p;
}

export interface CacheOptions {
  persist?: boolean;             // keep a copy on disk
  staleWhileRefresh?: boolean;   // answer at once with an old value and refresh in the background
}

/** The cached value for `key`, fetched with `fn` when missing or older than `ttlMs`. */
export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>, opts: CacheOptions = {}): Promise<T> {
  if (opts.persist) loadFromDisk<T>(key, ttlMs);
  const e = entry<T>(key);
  if (e.has && e.exp > Date.now()) return Promise.resolve(e.value as T);
  if (opts.staleWhileRefresh && e.has) {
    const coolingDown = e.failedAt !== undefined && Date.now() - e.failedAt < RETRY_AFTER_FAIL_MS;
    if (!coolingDown) refresh(key, ttlMs, fn).catch(() => undefined);
    return Promise.resolve(e.value as T);
  }
  return refresh(key, ttlMs, fn);
}

/** The value now if there is one (fresh or stale), without waiting. Starts a refresh when it is due. */
export function peek<T>(key: string, ttlMs: number, fn: () => Promise<T>, opts: CacheOptions = {}): T | undefined {
  if (opts.persist) loadFromDisk<T>(key, ttlMs);
  const e = entry<T>(key);
  const due = !(e.has && e.exp > Date.now());
  const coolingDown = e.failedAt !== undefined && Date.now() - e.failedAt < RETRY_AFTER_FAIL_MS;
  if (due && !coolingDown && !backgroundOff) refresh(key, ttlMs, fn).catch(() => undefined);
  return e.has ? (e.value as T) : undefined;
}

/** The refresh running now for `key`, if any, so a hosted function can stay open until it ends. */
export function inflight(key: string): Promise<unknown> | undefined {
  return store.get(key)?.inflight;
}

/** The last stored value, however old, without fetching. */
export function lastValue<T>(key: string): T | undefined {
  const e = store.get(key);
  return e && e.has ? (e.value as T) : undefined;
}

/** Put a value in directly, for example one loaded from disk. */
export function prime<T>(key: string, value: T, ttlMs: number, atMs = Date.now()): void {
  const e = entry<T>(key);
  e.value = value;
  e.has = true;
  e.at = atMs;
  e.exp = atMs + ttlMs;
}

export function cacheMeta(key: string): CachedMeta {
  const e = store.get(key);
  if (!e) return { stale: false, at: null, error: null };
  return { stale: e.has && e.exp <= Date.now(), at: e.has ? e.at : null, error: e.lastError ?? null };
}

/** Wait for a promise up to `ms`. On time out the answer is undefined and the work carries on. */
export async function withDeadline<T>(p: Promise<T>, ms: number): Promise<{ value?: T; error?: string; timedOut: boolean }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((r) => { timer = setTimeout(() => r('timeout'), Math.max(0, ms)); });
  try {
    const won = await Promise.race([p.then((value) => ({ value })), timeout]);
    if (won === 'timeout') {
      p.catch(() => undefined);
      return { timedOut: true };
    }
    return { value: won.value, timedOut: false };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e), timedOut: false };
  } finally {
    clearTimeout(timer);
  }
}

/** For tests only. */
export function clearCache(): void {
  store.clear();
  persistedKeys.clear();
}
