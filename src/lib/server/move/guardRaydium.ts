// The Raydium standard pool program may only be used to add or remove liquidity, signed by the wallet, with every
// token account the wallet's side uses being one of the wallet's own standard accounts. Coins from a pool can then
// only reach the wallet. Tags, sizes and slots come from raydium.ts (raydium-sdk-V2, read 8 Dec 2026).
import { PublicKey, type TransactionInstruction } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { REGISTRY } from '../prices';
import { ADD_BYTES, ADD_SLOTS, ADD_TAG, RAYDIUM_AMM_V4, REMOVE_BYTES, REMOVE_SLOTS, REMOVE_TAG } from './raydium';

const RAYDIUM = new PublicKey(RAYDIUM_AMM_V4);
const coinAccounts = new Map<string, Set<string>>();

/** The wallet's standard classic token account for every coin in the registry. Kept for the life of the server. */
function registryAccounts(wallet: PublicKey): Set<string> {
  const key = wallet.toBase58();
  let set = coinAccounts.get(key);
  if (!set) {
    set = new Set(REGISTRY.tokens.map((t) => getAssociatedTokenAddressSync(new PublicKey(t.mint), wallet, false, TOKEN_PROGRAM_ID).toBase58()));
    if (coinAccounts.size > 500) coinAccounts.clear();
    coinAccounts.set(key, set);
  }
  return set;
}

/** Null when the instruction is not Raydium's or is an allowed use of it, else the reason in plain words. */
export function raydiumUseProblem(ix: TransactionInstruction, wallet: PublicKey): string | null {
  if (!ix.programId.equals(RAYDIUM)) return null;
  const tag = ix.data[0];
  const slots = tag === ADD_TAG && ix.data.length === ADD_BYTES ? ADD_SLOTS
    : tag === REMOVE_TAG && ix.data.length === REMOVE_BYTES ? REMOVE_SLOTS : null;
  if (!slots) return 'A Raydium pool instruction does something other than add or remove liquidity.';
  if (ix.keys.length !== slots.count) return 'A Raydium pool instruction has an unexpected list of accounts.';
  if (!ix.keys[0].pubkey.equals(TOKEN_PROGRAM_ID)) return 'A Raydium pool instruction names the wrong token program.';
  const owner = ix.keys[slots.owner];
  if (!owner.pubkey.equals(wallet) || !owner.isSigner) return 'A Raydium pool instruction is not signed by the wallet.';
  const lpAccount = getAssociatedTokenAddressSync(ix.keys[slots.lpMint].pubkey, wallet, false, TOKEN_PROGRAM_ID);
  if (!ix.keys[slots.userLp].pubkey.equals(lpAccount)) return 'A Raydium pool instruction uses a pool share account that is not the wallet\'s own.';
  const own = registryAccounts(wallet);
  for (const s of [slots.userA, slots.userB]) {
    if (!own.has(ix.keys[s].pubkey.toBase58())) return 'A Raydium pool instruction would send coins to an account that is not the wallet\'s own.';
  }
  return null;
}
