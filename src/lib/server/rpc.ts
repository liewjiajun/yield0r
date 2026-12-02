// Contract file. One shared Solana connection for the data layer and the move engine.
import { Connection } from '@solana/web3.js';

const DEFAULT_RPC = 'https://api.mainnet-beta.solana.com';
let conn: Connection | null = null;

/** The RPC address in use. Set SOLANA_RPC_URL to use a private one. Never send this to the browser. */
export function rpcUrl(): string {
  return process.env.SOLANA_RPC_URL || DEFAULT_RPC;
}

export function getConnection(): Connection {
  // The library's own retry on a 429 sleeps silently for up to 8 s. We turn it off and retry ourselves.
  if (!conn) conn = new Connection(rpcUrl(), { commitment: 'confirmed', disableRetryOnRateLimit: true });
  return conn;
}

const RETRYABLE = /429|too many requests|fetch failed|ECONNRESET|ETIMEDOUT|socket hang up|503|502/i;

/** Run an RPC call, waiting and retrying when the endpoint is busy. Other errors are thrown at once. */
export async function withBackoff<T>(fn: () => Promise<T>, tries = 4, firstWaitMs = 600): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (!RETRYABLE.test(msg) || i === tries - 1) throw e;
      await new Promise((r) => setTimeout(r, firstWaitMs * Math.pow(2, i)));
    }
  }
  throw lastError;
}
