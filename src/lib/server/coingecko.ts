// CoinGecko client: spot prices and 30 day price history.
// Key handling follows https://docs.coingecko.com (checked 3 Dec 2026):
//   Pro key:  base https://pro-api.coingecko.com/api/v3, header x-cg-pro-api-key
//   Demo key: base https://api.coingecko.com/api/v3,     header x-cg-demo-api-key
//   No key:   base https://api.coingecko.com/api/v3, no header, low shared rate limit.
// COINGECKO_API_KEY holds the key. COINGECKO_PLAN=demo or =pro says which kind it is. When the plan is
// not given, the first call tries Pro and, if CoinGecko refuses it (400, 401 or 403), tries Demo, and
// remembers whichever worked.
// Live checks on 4 December 2026 covered Pro spot prices and 30 day price history.
import type { SeriesPoint } from '../math';
import { getJson, HttpError, makeLimiter, type Priority } from './http';

const PUBLIC_BASE = 'https://api.coingecko.com/api/v3';
const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';

export type CgPlan = 'none' | 'demo' | 'pro';

export interface CgConfig {
  plan: CgPlan;
  base: string;                  // ends in /api/v3
  headers: Record<string, string>;
  spacingMs: number;             // least time between two calls from this process
}

let detectedPlan: 'demo' | 'pro' | null = null;

function planConfig(plan: CgPlan, key: string): CgConfig {
  if (plan === 'demo') return { plan, base: PUBLIC_BASE, headers: { 'x-cg-demo-api-key': key }, spacingMs: 2100 };
  if (plan === 'pro') return { plan, base: PRO_BASE, headers: { 'x-cg-pro-api-key': key }, spacingMs: 250 };
  return { plan: 'none', base: PUBLIC_BASE, headers: {}, spacingMs: 2500 };
}

export function cgConfig(env: Record<string, string | undefined> = process.env): CgConfig {
  const key = env.COINGECKO_API_KEY?.trim();
  if (!key) return planConfig('none', '');
  const stated = (env.COINGECKO_PLAN ?? '').trim().toLowerCase();
  if (stated === 'demo' || stated === 'pro') return planConfig(stated, key);
  return planConfig(detectedPlan ?? 'pro', key);
}

/** True when a key is set but its plan is neither stated nor found yet. */
function planUnknown(env = process.env): boolean {
  const stated = (env.COINGECKO_PLAN ?? '').trim().toLowerCase();
  return !!env.COINGECKO_API_KEY?.trim() && stated !== 'demo' && stated !== 'pro' && detectedPlan === null;
}

// Calls go out one at a time, spaced apart, because the public limit is per IP and shared.
const schedule = makeLimiter(() => cgConfig().spacingMs);

/** With a key of unstated plan, finds the plan with one `/ping` call before other callers rely on it. */
export async function ensurePlan(): Promise<void> {
  if (!planUnknown()) return;
  await cgGet('/ping').catch(() => undefined);
}

export function cgGet<T>(path: string, opts: { timeoutMs?: number; priority?: Priority } = {}): Promise<T> {
  const { timeoutMs = 15_000, priority = 'high' } = opts;
  const call = (cfg: CgConfig) => getJson<T>(`${cfg.base}${path}`, { timeoutMs, headers: cfg.headers, retries: 1, retryWaitMs: 6000 });
  return schedule(async () => {
    if (!planUnknown()) return call(cgConfig());
    const key = process.env.COINGECKO_API_KEY!.trim();
    try {
      const out = await call(planConfig('pro', key));
      detectedPlan = 'pro';
      return out;
    } catch (e) {
      if (!(e instanceof HttpError) || ![400, 401, 403].includes(e.status)) throw e;
      const out = await call(planConfig('demo', key));
      detectedPlan = 'demo';
      return out;
    }
  }, priority);
}

export interface CgSimplePrice { usd?: number; usd_24h_change?: number; last_updated_at?: number }   // last_updated_at is in seconds

/** Spot USD prices for CoinGecko ids. Ids CoinGecko does not know are missing from the result. */
export async function cgSimplePrices(ids: string[]): Promise<Record<string, CgSimplePrice>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  const out: Record<string, CgSimplePrice> = {};
  for (let i = 0; i < uniq.length; i += 50) {
    const part = uniq.slice(i, i + 50);
    const q = `/simple/price?ids=${encodeURIComponent(part.join(','))}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true`;
    Object.assign(out, await cgGet<Record<string, CgSimplePrice>>(q));
  }
  return out;
}

interface MarketChart { prices?: [number, number][]; market_caps?: [number, number][] }

export interface Chart {
  prices: SeriesPoint[];
  marketCapUsd: number | null;   // the latest market cap in the chart, null when CoinGecko gives none
}

function toSeries(rows: [number, number][] | undefined): SeriesPoint[] {
  const pts: SeriesPoint[] = [];
  for (const row of rows ?? []) {
    const [t, v] = row;
    if (Number.isFinite(t) && Number.isFinite(v) && v > 0) pts.push({ t, v });
  }
  return pts.sort((a, b) => a.t - b.t);
}

export function parseChart(body: MarketChart): Chart {
  const caps = toSeries(body.market_caps);
  return { prices: toSeries(body.prices), marketCapUsd: caps.length ? caps[caps.length - 1].v : null };
}

/** USD price history. Without `interval` CoinGecko returns hourly points for 2 to 90 days. */
export async function cgMarketChart(id: string, days = 30, priority: Priority = 'low'): Promise<Chart> {
  const path = `/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}`;
  return parseChart(await cgGet<MarketChart>(path, { timeoutMs: 20_000, priority }));
}

/** Native SOL as CoinGecko's wallet balances name it. */
export const NATIVE_SOL_ADDRESS = '11111111111111111111111111111111';

export interface CgBalance { address: string; symbol: string | null; valueUsd: number | null }

interface WalletBalancesBody {
  data?: { attributes?: { balances?: { address?: string; symbol?: string | null; value_usd?: string | number | null }[] } };
}

/** Each balance's mint, symbol and USD value; a value CoinGecko could not give stays null. */
export function parseWalletBalances(body: WalletBalancesBody): CgBalance[] {
  const out: CgBalance[] = [];
  for (const b of body.data?.attributes?.balances ?? []) {
    if (typeof b.address !== 'string' || !b.address) continue;
    const raw = b.value_usd;
    const n = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
    out.push({ address: b.address, symbol: b.symbol ?? null, valueUsd: Number.isFinite(n) ? n : null });
  }
  return out;
}

/**
 * A wallet's Solana coins valued by CoinGecko (`/onchain/wallets/{address}/balances?networks=solana`,
 * top 50 by value). Pro plan only: null without a Pro key, and null on any error.
 */
export async function cgWalletBalances(address: string, timeoutMs = 3000): Promise<CgBalance[] | null> {
  try {
    await ensurePlan();
    if (cgConfig().plan !== 'pro') return null;
    const path = `/onchain/wallets/${encodeURIComponent(address)}/balances?networks=solana`;
    return parseWalletBalances(await cgGet<WalletBalancesBody>(path, { timeoutMs }));
  } catch {
    return null;
  }
}

export const CG_ATTRIBUTION = { label: 'Price data provided by CoinGecko', url: 'https://www.coingecko.com/en/api' };
