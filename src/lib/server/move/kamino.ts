// Kamino Lend: deposit and withdraw instructions, and a wallet's deposit in one reserve.
// Docs: https://api.kamino.finance/ktx/documentation/json (amount is in whole coins, as a decimal string).
import type { TransactionInstruction } from '@solana/web3.js';
import { ApiError, callJson, KAMINO_BASE } from './http';
import { fromKamino, type KaminoIx } from './ix';

/** Kamino Lend program, named as the default programId in https://api.kamino.finance/openapi/json */
export const KAMINO_LEND = 'KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD';

export interface KaminoIxs {
  instructions: TransactionInstruction[];
  lookupTables: string[];
}

interface KtxResponse { instructions?: KaminoIx[]; lutsByAddress?: Record<string, string[]> }

/** A plain sentence for the Kamino error codes listed in the transactions API. */
export function kaminoErrorText(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null;
  switch (e.code) {
    case 'KLEND_OBLIGATION_NOT_FOUND': return 'This wallet has nothing deposited in Kamino Lend, so there is nothing to take out.';
    case 'KLEND_RESERVE_NOT_FOUND': return 'Kamino does not know this reserve in that market.';
    case 'KLEND_MARKET_NOT_FOUND': return 'Kamino does not know this market.';
    case 'DECIMAL_TO_LAMPORTS_OVERFLOW': return 'The amount is too large for Kamino to handle.';
    case 'TRANSACTION_SIZE_ERROR': return 'Kamino could not fit its instructions into one transaction.';
    default: return null;
  }
}

async function ktx(kind: 'deposit' | 'withdraw', wallet: string, market: string, reserve: string, amount: string): Promise<KaminoIxs> {
  const res = await callJson<KtxResponse>(`${KAMINO_BASE}/ktx/klend/${kind}-instructions`, {
    body: { wallet, market, reserve, amount },
  });
  const list = res.instructions ?? [];
  if (list.length === 0) throw new Error(`Kamino returned no ${kind} instruction.`);
  return { instructions: list.map(fromKamino), lookupTables: Object.keys(res.lutsByAddress ?? {}) };
}

export function kaminoDepositIxs(wallet: string, market: string, reserve: string, amountWhole: string) {
  return ktx('deposit', wallet, market, reserve, amountWhole);
}

export function kaminoWithdrawIxs(wallet: string, market: string, reserve: string, amountWhole: string) {
  return ktx('withdraw', wallet, market, reserve, amountWhole);
}

interface LoanDeposit { reserve: string; tokenMint: string; tokenAmount: string; maxWithdrawableAmount?: string }
interface Loan { loanInfo?: { collateral?: { deposits?: LoanDeposit[] } } }
interface ObligationRow { obligationAddress: string; humanTag?: string }

/**
 * How much the wallet can take out of one Kamino reserve, in whole coins as a decimal string.
 * Reads the wallet's obligations, then each loan's deposits. Uses the withdrawable amount Kamino reports,
 * which is lower than the deposit when the wallet also borrows. "0" when the wallet has none.
 */
export async function kaminoDepositWhole(wallet: string, market: string, reserve: string): Promise<string> {
  const rows = await callJson<ObligationRow[]>(`${KAMINO_BASE}/kamino-market/${market}/users/${wallet}/obligations`);
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row.humanTag && row.humanTag !== 'Vanilla') continue;      // the transactions API works on the plain kind only
    const loan = await callJson<Loan>(`${KAMINO_BASE}/klend/loans/${row.obligationAddress}`);
    const dep = loan.loanInfo?.collateral?.deposits?.find((d) => d.reserve === reserve);
    if (dep) return dep.maxWithdrawableAmount ?? dep.tokenAmount;
  }
  return '0';
}
