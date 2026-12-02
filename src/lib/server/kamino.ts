// Kamino Lend: main market reserve rates and sizes, and a wallet's deposits.
// `supplyApy` is a yearly rate as a fraction (0.041786 = 4.18%); it matched DefiLlama on 3 Dec 2026.
// The reserve metrics carry no reward field, so any Kamino farm rewards are not in these rates.
import type { Rate } from '../types';
import { cached } from './cache';
import { getJson } from './http';
import { REGISTRY } from './prices';

export const KAMINO_API = 'https://api.kamino.finance';
export const KAMINO_MAIN = REGISTRY.kaminoMainMarket;
export const KAMINO_RATE_SOURCE = 'Kamino Lend API, supply rate';
export const MIN_KAMINO_TVL = 5_000_000;

export const kaminoUrl = (market: string, reserve: string) => `https://kamino.com/borrow/reserve/${market}/${reserve}`;

interface ReserveRow { reserve: string; liquidityToken: string; liquidityTokenMint: string; supplyApy: string; totalSupplyUsd: string }

export interface KaminoReserve {
  market: string;
  reserve: string;
  mint: string;
  symbol: string;
  rate: Rate;
  tvlUsd: number | null;
}

export function parseReserves(market: string, rows: ReserveRow[], at: string): KaminoReserve[] {
  return rows.map((r) => {
    const apy = Number(r.supplyApy) * 100;
    const tvl = Number(r.totalSupplyUsd);
    return {
      market,
      reserve: r.reserve,
      mint: r.liquidityTokenMint,
      symbol: r.liquidityToken,
      rate: { apy: Number.isFinite(apy) ? apy : 0, baseApy: Number.isFinite(apy) ? apy : 0, rewardApy: 0, apy30dMean: null, method: 'protocol', source: KAMINO_RATE_SOURCE, at },
      tvlUsd: Number.isFinite(tvl) ? tvl : null,
    };
  });
}

/** The reserves the board lists: at least $5M supplied and a rate above 0 (SPEC "Venues"). */
export function listedReserves(all: KaminoReserve[]): KaminoReserve[] {
  return all.filter((r) => r.tvlUsd !== null && r.tvlUsd >= MIN_KAMINO_TVL && r.rate.apy > 0);
}

export interface KaminoReserves { reserves: KaminoReserve[]; at: string }

export function fetchKaminoReserves(market = KAMINO_MAIN): Promise<KaminoReserves> {
  return cached(`kamino:reserves:${market}`, 60_000, async () => {
    const rows = await getJson<ReserveRow[]>(`${KAMINO_API}/kamino-market/${market}/reserves/metrics`, { timeoutMs: 6000 });
    const at = new Date().toISOString();
    return { reserves: parseReserves(market, rows, at), at };
  });
}

/** The market's display name, which DefiLlama uses as `poolMeta` (e.g. "SOL/BTC Market"). */
export function fetchKaminoMarketName(market = KAMINO_MAIN): Promise<string | null> {
  return cached(`kamino:market-name:${market}`, 6 * 3_600_000, async () => {
    const rows = await getJson<{ lendingMarket: string; name: string }[]>(`${KAMINO_API}/v2/kamino-market`, { timeoutMs: 6000 });
    return rows.find((m) => m.lendingMarket === market)?.name ?? null;
  });
}

export interface KaminoDeposit {
  obligation: string;
  reserve: string;
  mint: string;
  amount: string;                // whole coins, decimal string, as Kamino gives it
  hasDebt: boolean;              // the obligation also borrows: the deposit backs a loan
}

export interface KaminoWallet { deposits: KaminoDeposit[]; skipped: number }

interface ObligationRow { obligationAddress: string; obligationTag?: number; humanTag?: string }
interface LoanInfo {
  loanInfo?: {
    collateral?: { deposits?: { reserve: string; tokenMint: string; tokenAmount: string }[] };
    debt?: { borrows?: { tokenAmount: string }[] };
  };
}

export function parseLoan(obligation: string, body: LoanInfo): KaminoDeposit[] {
  const borrows = body.loanInfo?.debt?.borrows ?? [];
  const hasDebt = borrows.some((b) => Number(b.tokenAmount) > 0);
  return (body.loanInfo?.collateral?.deposits ?? [])
    .filter((d) => Number(d.tokenAmount) > 0)
    .map((d) => ({ obligation, reserve: d.reserve, mint: d.tokenMint, amount: d.tokenAmount, hasDebt }));
}

/**
 * A wallet's plain deposits in one market. Only "Vanilla" obligations (tag 0) are read: other kinds
 * are leverage products, which v0.1 does not handle; they are counted in `skipped`.
 * Amounts come from /klend/loans/{obligation}, which gives coins rather than Kamino's internal units.
 */
export async function fetchKaminoDeposits(wallet: string, market = KAMINO_MAIN): Promise<KaminoWallet> {
  const rows = await getJson<ObligationRow[]>(`${KAMINO_API}/kamino-market/${market}/users/${wallet}/obligations`, { timeoutMs: 8000 });
  const deposits: KaminoDeposit[] = [];
  let skipped = 0;
  for (const o of rows) {
    if (o.obligationTag !== 0) {
      skipped++;
      continue;
    }
    const loan = await getJson<LoanInfo>(`${KAMINO_API}/klend/loans/${o.obligationAddress}`, { timeoutMs: 8000 });
    deposits.push(...parseLoan(o.obligationAddress, loan));
  }
  return { deposits, skipped };
}
