// A move into a Raydium standard pool: leave the source, swap into the pool's coins, add liquidity.
import { getPricesUsd } from '../prices';
import { leave, toNative, wsolWarning, type BuildInput, type Built } from './build';
import { PlainError } from './http';
import type { Group } from './pack';
import { addGroup } from './poolGroups';
import {
  coin, fitOneSide, fitTwoSides, lessBps, lpFor, other, partnerNeeded, priceCheck, resizeSwap, shareUsd, type AddFit, type Side,
} from './poolMath';
import { amt, atLeast, isSol, jupSwap, side, swapSummary, type CoinAmt, type Swapped } from './poolParts';
import { PROTOCOL_NAME, WSOL } from './resolve';
import { pretty, rawToNumber, toWhole } from './units';

const usdOf = (c: CoinAmt[], prices: Record<string, { usd: number }>): number | null => {
  let t = 0;
  for (const x of c) {
    if (x.raw === BigInt(0)) continue;
    const p = prices[x.mint]?.usd;
    if (p === undefined) return null;
    t += rawToNumber(x.raw, x.decimals) * p;
  }
  return t;
};

/** Native SOL a swap sends out of the wallet (negative) or brings in, before fees. */
const swapNative = (s: Swapped, inMint: string, outMint: string) =>
  (isSol(inMint) ? -s.inRaw : BigInt(0)) + (isSol(outMint) ? s.outRaw : BigInt(0));

export async function buildInto(inp: BuildInput): Promise<Built> {
  const { from, to, wallet, amountRaw, slippageBps } = inp;
  const pool = inp.pool!;
  const prices = await getPricesUsd([pool.a.mint, pool.b.mint, from.mint, WSOL]);
  const refused = priceCheck(pool, prices[pool.a.mint]?.usd, prices[pool.b.mint]?.usd);
  if (refused) throw new PlainError(refused);

  const groups: Group[] = [];
  const labels: string[] = [];
  const after: string[] = [];
  const nativeAfter: bigint[] = [];
  let native = BigInt(0);
  const push = (g: Group, label: string, where: string) => { groups.push(g); labels.push(label); after.push(where); nativeAfter.push(native); };
  const src = { mint: from.mint, symbol: from.symbol, decimals: from.decimals };
  const inWhole = toWhole(amountRaw, from.decimals);

  // Native SOL bookkeeping: what leaves a lending venue as SOL arrives as plain SOL, Jupiter's swaps take and give
  // plain SOL (wrapAndUnwrapSol), and the add wraps what the pool takes and closes the rest back to plain SOL.
  const left = await leave(inp);
  if (left.group) {
    if (from.mint === WSOL) native += amountRaw;
    push(left.group, `Take ${pretty(inWhole)} ${from.symbol} out of ${PROTOCOL_NAME[from.protocol]}`, `in your wallet as ${pretty(inWhole)} ${from.symbol}`);
  }
  if (from.mint === WSOL) toNative(groups, left.form, wallet);

  const srcSide: Side | null = from.mint === pool.a.mint ? 'a' : from.mint === pool.b.mint ? 'b' : null;
  const swaps: Swapped[] = [];
  let fit: AddFit;
  let leftover: CoinAmt[];
  if (srcSide) {
    const o = other(srcSide);
    let swapIn = amountRaw / BigInt(2);
    let s = await jupSwap(inp, src, coin(pool, o), swapIn);
    let f = fitOneSide(pool, o, s.minRaw, amountRaw - swapIn, slippageBps);
    if (!f) {
      swapIn = resizeSwap(amountRaw, swapIn, partnerNeeded(pool, o, s.minRaw));
      s = await jupSwap(inp, src, coin(pool, o), swapIn);
      f = fitOneSide(pool, o, s.minRaw, amountRaw - swapIn, slippageBps);
    }
    if (!f) throw new PlainError(`The swap into ${coin(pool, o).symbol} would not leave enough ${from.symbol} to add at the pool's ratio, so the maxx was not built.`);
    fit = f;
    swaps.push(s);
    native += swapNative(s, from.mint, coin(pool, o).mint);
    leftover = [amt(coin(pool, o), s.outRaw - s.minRaw), amt(src, f.partnerMax - f.partnerNeed)];
    push(s.group, s.label, `in your wallet as ${atLeast([amt(coin(pool, o), s.minRaw), amt(src, amountRaw - swapIn)])}`);
  } else {
    const half = amountRaw / BigInt(2);
    const sa = await jupSwap(inp, src, pool.a, half);
    const sb = await jupSwap(inp, src, pool.b, amountRaw - half);
    const f = fitTwoSides(pool, sa.minRaw, sb.minRaw, slippageBps);
    if (!f) throw new PlainError(`The swaps would not give ${pool.a.symbol} and ${pool.b.symbol} at the pool's ratio, so the maxx was not built.`);
    fit = f;
    swaps.push(sa, sb);
    native += swapNative(sa, from.mint, pool.a.mint);
    push(sa.group, sa.label, `in your wallet as ${atLeast([amt(pool.a, sa.minRaw), amt(src, amountRaw - half)])}`);
    native += swapNative(sb, from.mint, pool.b.mint);
    push(sb.group, sb.label, `in your wallet as ${atLeast([amt(pool.a, sa.minRaw), amt(pool.b, sb.minRaw)])}`);
    const o = other(f.exactSide);
    leftover = [
      amt(coin(pool, f.exactSide), (f.exactSide === 'a' ? sa : sb).outRaw - f.exact),
      amt(coin(pool, o), (o === 'a' ? sa : sb).outRaw - f.partnerNeed),
    ];
  }

  const add = addGroup(wallet, pool, fit);
  native -= add.solUsed;
  const lpExpected = lpFor(pool, fit.exactSide, fit.exact);
  push(add.group, add.label, `in the ${pool.name} pool on Raydium as about ${pretty(toWhole(lpExpected, to.decimals))} ${to.symbol}`);

  leftover = leftover.filter((c) => c.raw > BigInt(0));
  const pa = prices[pool.a.mint]?.usd;
  const pb = prices[pool.b.mint]?.usd;
  const inUsd = usdOf([amt(src, amountRaw)], prices);
  const outUsd = shareUsd(pool, lpExpected, pa, pb);
  const warnings = [
    `The pool takes ${pool.name} at its own ratio. What it does not take, about ${leftover.map((c) => `${pretty(toWhole(c.raw, c.decimals))} ${c.symbol}`).join(' and ') || 'nothing'}, stays in your wallet.`,
    ...(await wsolWarning(inp, groups)),
  ];
  if (inUsd !== null && outUsd !== null && outUsd < 0.98 * inUsd) {
    throw new PlainError(`At market prices this maxx puts in $${inUsd.toFixed(2)} and gets a pool share worth $${outUsd.toFixed(2)}, which loses too much, so it was not built.`);
  }
  return {
    groups, labels, after, nativeAfter, warnings,
    inWhole,
    outExpectedRaw: lpExpected,
    // The add instruction has no floor on shares: it takes the exact side exactly and refuses when the pool would
    // take less of the other side than its least, which holds the pool ratio within the slippage. Shares for a
    // fixed amount move with the square root of the ratio, so the expected shares less the full slippage is shown.
    outMinRaw: lessBps(lpExpected, slippageBps),
    swap: swapSummary(swaps),
    tooLarge: srcSide ? undefined : `Maxxing ${from.symbol} into this pool takes more steps than one approval can hold. Maxx it to ${pool.a.symbol} or ${pool.b.symbol} first.`,
    pool: {
      lp: { pool: pool.id, a: side(amt(pool.a, add.a)), b: side(amt(pool.b, add.b)), shareUsd: outUsd },
      leftover, inUsd, outUsd, leftUsd: usdOf(leftover, prices),
    },
  };
}
