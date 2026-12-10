// A wallet's holdings: SOL, token accounts (Token and Token-2022), Jupiter Lend positions and
// Kamino main market deposits. Only coins in the registry are tracked; the rest are counted.
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { PublicKey } from '@solana/web3.js';
import type { Holding, Portfolio, Suggestion, Venue } from '../types';
import { withDeadline } from './cache';
import { cgWalletBalances, NATIVE_SOL_ADDRESS, type CgBalance } from './coingecko';
import { fetchJupPositions, fetchJupVaults, type JupPosition, type JupVaults } from './jupiterLend';
import { fetchKaminoDeposits, fetchKaminoReserves, type KaminoWallet } from './kamino';
import { readLpShares, priceLpHolding } from './lp-holdings';
import { peekStake } from './lst';
import { getPricesUsd, regToken, tokenInfo, WSOL, type PriceUsd, type RegToken } from './prices';
import { getConnection, withBackoff } from './rpc';
import { noSuggestionReason, suggestFor } from './suggest';
import { buildYields, stack } from './venues';

export const MIN_HOLDING_USD = 1;
/** The most of the portfolio's time CoinGecko's wallet balances may take. */
export const OTHER_USD_BUDGET_MS = 3000;

/**
 * What the coins yield0r does not track are worth: CoinGecko's value for every balance whose mint is
 * not in the registry and is not SOL (native or wrapped). Only numeric values count. Null when the
 * balances are not known.
 */
export function otherUsdFrom(balances: CgBalance[] | null | undefined, skip: ReadonlySet<string> = new Set()): number | null {
  if (!balances) return null;
  let sum = 0;
  for (const b of balances) {
    if (b.address === NATIVE_SOL_ADDRESS || b.address === WSOL || regToken(b.address) || skip.has(b.address)) continue;
    if (b.valueUsd !== null && Number.isFinite(b.valueUsd)) sum += b.valueUsd;
  }
  return sum;
}

/** A plain words error for a bad address, or null when it is a valid Solana address. */
export function addressError(address: string | null): string | null {
  if (!address || !address.trim()) return 'Add a Solana wallet address to the link, for example ?address=YourWalletAddress.';
  try {
    new PublicKey(address.trim());
    return null;
  } catch {
    return `"${address.slice(0, 60)}" is not a Solana wallet address. Check it and paste it again.`;
  }
}

/** Integer smallest-unit string to whole coins, e.g. 1250500000 with 6 decimals is "1250.5". */
export function rawToAmount(raw: bigint, decimals: number): string {
  const neg = raw < BigInt(0);
  const s = (neg ? -raw : raw).toString().padStart(decimals + 1, '0');
  const whole = s.slice(0, s.length - decimals);
  const frac = decimals > 0 ? s.slice(s.length - decimals).replace(/0+$/, '') : '';
  return (neg ? '-' : '') + whole + (frac ? `.${frac}` : '');
}

/** Whole coins as a decimal string to the smallest unit, cutting extra digits rather than rounding up. */
export function amountToRaw(amount: string, decimals: number): bigint {
  const m = /^(\d*)(?:\.(\d*))?$/.exec(amount.trim());
  if (!m) return BigInt(0);
  const frac = (m[2] ?? '').slice(0, decimals).padEnd(decimals, '0');
  return BigInt((m[1] || '0') + frac);
}

interface Raw { token: RegToken; raw: bigint }

/** SOL and token balances, summed per mint. Wrapped SOL is added to native SOL. */
async function walletBalances(owner: PublicKey): Promise<{ balances: Map<string, bigint>; tokenMints: Set<string> }> {
  const conn = getConnection();
  const [lamports, classic, t22] = await Promise.all([
    withBackoff(() => conn.getBalance(owner)),
    withBackoff(() => conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID })),
    withBackoff(() => conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID })),
  ]);
  const balances = new Map<string, bigint>([[WSOL, BigInt(lamports)]]);
  const tokenMints = new Set<string>();
  for (const acc of [...classic.value, ...t22.value]) {
    const info = (acc.account.data as { parsed?: { info?: { mint?: string; tokenAmount?: { amount?: string } } } }).parsed?.info;
    const mint = info?.mint, amt = info?.tokenAmount?.amount;
    if (!mint || !amt || !/^\d+$/.test(amt) || amt === '0') continue;
    balances.set(mint, (balances.get(mint) ?? BigInt(0)) + BigInt(amt));
    tokenMints.add(mint);
  }
  return { balances, tokenMints };
}

/** The rate a staking coin earns by itself: our measurement when trusted, otherwise unknown. */
function stakeApy(t: RegToken): number | null {
  if (!t.isLst || !t.coingeckoId) return null;
  const m = peekStake(t.coingeckoId);
  return m && m.trusted && m.growth ? m.growth.apy : null;
}

function makeHolding(id: string, protocol: Holding['protocol'], venueId: string | null, r: Raw, price: PriceUsd | undefined, apy: number, unknown = false): Holding {
  const amount = rawToAmount(r.raw, r.token.decimals);
  const usdValue = price ? Number(amount) * price.usd : null;
  return {
    id, protocol, venueId, token: tokenInfo(r.token), amount, amountRaw: r.raw.toString(),
    priceUsd: price?.usd ?? null, usd: usdValue, priceSource: price?.source ?? 'unknown',
    currentApy: apy, earningPerYearUsd: usdValue === null ? null : (usdValue * apy) / 100,
    ...(unknown ? { rateUnknown: true } : {}),
  };
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function buildPortfolio(address: string): Promise<Portfolio> {
  const owner = new PublicKey(address.trim());
  const wallet = owner.toBase58();
  const warnings: string[] = [];
  const others = withDeadline(cgWalletBalances(wallet, OTHER_USD_BUDGET_MS), OTHER_USD_BUDGET_MS).then((r) => r.value);
  const [bal, jupPos, jupV, kam, yields] = await Promise.all([
    walletBalances(owner).catch((e) => { warnings.push(`The Solana network did not return this wallet's balances (${msg(e)}), so coins held in the wallet are missing.`); return null; }),
    fetchJupPositions(wallet).catch((e) => { warnings.push(`Jupiter Lend did not return this wallet's positions (${msg(e)}).`); return null; }),
    fetchJupVaults().catch(() => null as JupVaults | null),
    fetchKaminoDeposits(wallet).catch((e) => { warnings.push(`Kamino did not return this wallet's deposits (${msg(e)}), so Kamino Lend positions are missing.`); return null as KaminoWallet | null; }),
    buildYields(5000),
  ]);
  const venues = new Map<string, Venue>(yields.venues.map((v) => [v.id, v]));
  const vaults = jupV?.vaults ?? [];
  const receiptToAsset = new Map(vaults.map((v) => [v.receipt.mint, v]));
  let otherTokens = 0;
  // Pool shares: one Raydium call for the coins the registry does not know, run beside the Kamino reserves.
  const lpRead = bal ? readLpShares(bal.balances, { skip: (m) => receiptToAsset.has(m) }) : Promise.resolve(null);

  // Jupiter Lend. On 3 Dec 2026 a wallet holding 72,047 jlUSDC in a token account that is not its
  // associated account showed 0 in the positions API. So for each vault we take the larger of the
  // API figure and every receipt coin the wallet holds, valued at Jupiter's own exchange rate.
  // Either way each vault becomes one holding, and the receipt coin is never counted again.
  const positions = new Map<string, JupPosition>((jupPos ?? []).map((p) => [p.receiptMint, p]));
  let fromWallet = 0;
  for (const [mint, raw] of bal?.balances ?? []) {
    const v = receiptToAsset.get(mint);
    if (!v || v.assetsPerShare === null) continue;
    const assets = Number(rawToAmount(raw, v.receipt.decimals)) * v.assetsPerShare;
    const assetsRaw = amountToRaw(assets.toFixed(v.deposit.decimals), v.deposit.decimals);
    const api = positions.get(mint);
    if (api && BigInt(api.shares) >= raw) continue;
    positions.set(mint, { assetMint: v.assetMint, receiptMint: mint, shares: raw.toString(), underlyingAssets: assetsRaw.toString(), decimals: v.deposit.decimals });
    fromWallet++;
  }
  if (fromWallet) warnings.push(`${fromWallet} Jupiter Lend ${fromWallet === 1 ? 'position is' : 'positions are'} worked out from the receipt coins in the wallet at Jupiter's own exchange rate, because Jupiter's position list did not show ${fromWallet === 1 ? 'it' : 'them'} in full.`);

  const raws: { id: string; protocol: Holding['protocol']; venueId: string | null; r: Raw; apy: number | null; noMove?: string }[] = [];
  for (const p of positions.values()) {
    const t = regToken(p.assetMint);
    if (!t) { otherTokens++; continue; }
    const id = `jupiter-lend:${p.assetMint}`;
    raws.push({ id, protocol: 'jupiter-lend', venueId: venues.has(id) ? id : null, r: { token: t, raw: BigInt(p.underlyingAssets) }, apy: venues.get(id)?.rate.apy ?? null });
  }
  const lp = await lpRead;
  if (lp?.warning) warnings.push(lp.warning);
  if (bal) {
    for (const [mint, raw] of bal.balances) {
      if (receiptToAsset.has(mint)) continue;                 // the Jupiter Lend position, already counted
      if (lp?.mints.has(mint)) continue;                      // a pool share, added below
      const t = regToken(mint);
      if (!t) { otherTokens++; continue; }
      if (t.isLst) {
        const id = `lst:${mint}`;
        const apy = stakeApy(t);
        raws.push({ id, protocol: 'lst', venueId: venues.has(id) ? id : null, r: { token: t, raw }, apy,
          noMove: apy === null ? `The staking rate of ${t.symbol} is not measured yet, so it is left out of the earnings total and no maxx is suggested for it.` : undefined });
      } else raws.push({ id: `wallet:${mint}`, protocol: 'wallet', venueId: null, r: { token: t, raw }, apy: 0 });
    }
  }
  const reserves = new Map(((await fetchKaminoReserves().catch(() => null))?.reserves ?? []).map((r) => [r.reserve, r]));
  for (const d of kam?.deposits ?? []) {
    const t = regToken(d.mint);
    if (!t) { otherTokens++; continue; }
    const id = `kamino-lend:${d.reserve}`;
    const supply = reserves.get(d.reserve)?.rate.apy ?? null;
    const stake = stakeApy(t);
    const listed = venues.get(id);
    const apy = listed?.rateUnknown ? null : listed?.rate.apy ?? (supply === null ? null : t.isLst ? (stake === null ? null : stack(stake, supply)) : supply);
    raws.push({ id, protocol: 'kamino-lend', venueId: venues.has(id) ? id : null, r: { token: t, raw: amountToRaw(d.amount, t.decimals) }, apy,
      noMove: d.hasDebt ? `Your ${t.symbol} on Kamino backs a loan, so yield0r does not suggest maxxing it and the loan is not subtracted from your total.` : undefined });
  }
  if (kam && kam.skipped > 0) warnings.push(`${kam.skipped} Kamino leveraged ${kam.skipped === 1 ? 'position is' : 'positions are'} not shown: yield0r does not handle leverage yet.`);

  const lpHoldings = lp?.holdings ?? [];
  const prices = await getPricesUsd([...raws.map((x) => x.r.token.mint), ...lpHoldings.flatMap((h) => [h.lp!.a.mint, h.lp!.b.mint])]);
  const holdings: Holding[] = [];
  const suggestions: Suggestion[] = [];
  let dropped = 0, missingPrice = 0;
  for (const x of raws) {
    if (x.apy === null && !x.noMove) x.noMove = `The current rate of your ${x.r.token.symbol} on ${x.protocol} is unknown, so no maxx is suggested for it.`;
    const h = makeHolding(x.id, x.protocol, x.venueId, x.r, prices[x.r.token.mint], x.apy ?? 0, x.apy === null);
    if (h.usd !== null && h.usd < MIN_HOLDING_USD) { dropped++; continue; }
    if (h.usd === null) missingPrice++;
    holdings.push(h);
    if (x.noMove) { warnings.push(x.noMove); continue; }
    const s = suggestFor(h, yields.venues);
    if (s.length) suggestions.push(...s);
    else warnings.push(noSuggestionReason(h, yields.venues));
  }
  // A pool share counts in the total but stays out of the earnings totals and gets no automatic suggestion.
  for (const share of lpHoldings) {
    const h = priceLpHolding(share, prices);
    if (h.usd !== null && h.usd < MIN_HOLDING_USD) { dropped++; continue; }
    if (h.usd === null) missingPrice++;
    holdings.push(h);
  }
  holdings.sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1));
  if (missingPrice) warnings.push(`${missingPrice} ${missingPrice === 1 ? 'holding has' : 'holdings have'} no price from CoinGecko or GeckoTerminal, so the totals leave ${missingPrice === 1 ? 'it' : 'them'} out.`);
  if (dropped) warnings.push(`${dropped} ${dropped === 1 ? 'holding' : 'holdings'} worth under $1 ${dropped === 1 ? 'is' : 'are'} not shown.`);

  const valued = holdings.filter((h) => h.usd !== null);
  const sum = (xs: number[]) => xs.reduce((s, n) => s + n, 0);
  const totalUsd = valued.length ? sum(valued.map((h) => h.usd!)) : null;
  const earning = valued.length ? sum(valued.map((h) => h.earningPerYearUsd ?? 0)) : null;
  const otherUsd = otherUsdFrom(await others, lp?.mints);
  const best = earning === null ? null : earning + sum(holdings.map((h) => suggestions.find((s) => s.holdingId === h.id)?.extraPerYearUsd ?? 0));
  return { address: wallet, at: new Date().toISOString(), totalUsd, earningPerYearUsd: earning, bestPerYearUsd: best,
    holdings, suggestions, otherTokens, otherUsd, warnings: [...yields.warnings, ...warnings] };
}
