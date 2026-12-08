// Reads from the Solana RPC that the move engine needs. Every call goes through withBackoff.
import { AddressLookupTableAccount, PublicKey, type Connection } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { withBackoff } from '../rpc';

export async function solBalanceLamports(conn: Connection, wallet: PublicKey): Promise<bigint> {
  return BigInt(await withBackoff(() => conn.getBalance(wallet, 'confirmed')));
}

/** Total of a coin across all the wallet's token accounts, in the smallest unit. Works for both token programs. */
export async function tokenBalanceRaw(conn: Connection, wallet: PublicKey, mint: string): Promise<bigint> {
  const res = await withBackoff(() => conn.getParsedTokenAccountsByOwner(wallet, { mint: new PublicKey(mint) }, 'confirmed'));
  let total = BigInt(0);
  for (const a of res.value) {
    const amt = (a.account.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } }).parsed?.info?.tokenAmount?.amount;
    if (amt) total += BigInt(amt);
  }
  return total;
}

export async function accountExists(conn: Connection, address: PublicKey): Promise<boolean> {
  const info = await withBackoff(() => conn.getAccountInfo(address, 'confirmed'));
  return info !== null;
}

/** Load lookup tables in one call. A table that is missing on chain is left out. */
export async function loadLookupTables(conn: Connection, addresses: string[]): Promise<AddressLookupTableAccount[]> {
  const uniq = [...new Set(addresses)];
  if (uniq.length === 0) return [];
  const keys = uniq.map((a) => new PublicKey(a));
  const infos = await withBackoff(() => conn.getMultipleAccountsInfo(keys, 'confirmed'));
  const out: AddressLookupTableAccount[] = [];
  infos.forEach((info, i) => {
    if (!info) return;
    out.push(new AddressLookupTableAccount({ key: keys[i], state: AddressLookupTableAccount.deserialize(info.data) }));
  });
  return out;
}

export async function latestBlockhash(conn: Connection): Promise<{ blockhash: string; lastValidBlockHeight: number }> {
  return withBackoff(() => conn.getLatestBlockhash('confirmed'));
}

/** Wait until the RPC's confirmed slot is past `slot`, so a simulation can see it as a recent slot. */
export async function waitPastSlot(conn: Connection, slot: number, timeoutMs = 8_000): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const now = await withBackoff(() => conn.getSlot('confirmed'));
    if (now > slot) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

/** Which of these accounts exist on chain, in one call. */
export async function existingAccounts(conn: Connection, keys: PublicKey[]): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const infos = await withBackoff(() => conn.getMultipleAccountsInfo(keys.slice(0, 100), 'confirmed'));
  return new Set(keys.filter((_, i) => infos[i] !== null).map((k) => k.toBase58()));
}

/** The balance of the wallet's standard (associated) token account for a classic token coin. 0 when it does not exist. */
export async function ataBalanceRaw(conn: Connection, wallet: PublicKey, mint: string): Promise<bigint> {
  const ata = getAssociatedTokenAddressSync(new PublicKey(mint), wallet);
  const res = await withBackoff(() => conn.getParsedTokenAccountsByOwner(wallet, { mint: new PublicKey(mint) }, 'confirmed'));
  const hit = res.value.find((a) => a.pubkey.equals(ata));
  const amt = (hit?.account.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } } | undefined)?.parsed?.info?.tokenAmount?.amount;
  return amt ? BigInt(amt) : BigInt(0);
}
