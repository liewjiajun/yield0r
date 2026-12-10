// A move out of a Raydium standard pool: remove liquidity, then swap into the destination coin and put it there.
import { getPricesUsd } from '../prices';
import { enter, wsolWarning, type BuildInput, type Built } from './build';
import { PlainError } from './http';
import type { Group } from './pack';
import { removeGroup } from './poolGroups';
import { coin, removeOut, shareUsd, type Side } from './poolMath';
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

/** The destination as the plan words it: "PYUSD on Kamino Lend", "USDC in your wallet". */
export function destName(to: BuildInput['to']): string {
  const where = PROTOCOL_NAME[to.protocol];
  return where === 'your wallet' ? `${to.symbol} in your wallet` : `${to.symbol} on ${where}`;
}

export async function buildOut(inp: BuildInput): Promise<Built> {
  const { from, to, wallet, amountRaw, slippageBps } = inp;
  const pool = inp.pool!;
  const prices = await getPricesUsd([pool.a.mint, pool.b.mint, to.mint, WSOL]);
  const out = removeOut(pool, amountRaw, slippageBps);
  if (out.minA <= BigInt(0) || out.minB <= BigInt(0)) throw new PlainError('That share of the pool is too small to take out.');
  if (inp.exitBoth && !(to.mint === pool.a.mint && (to.protocol === 'wallet' || to.protocol === 'lst'))) {
    throw new PlainError(`Taking both coins out as they are needs the destination to be ${pool.a.symbol} in your wallet.`);
  }

  const groups: Group[] = [];
  const labels: string[] = [];
  const after: string[] = [];
  const nativeAfter: bigint[] = [];
  // Native SOL: the remove closes the wrapped SOL account, so the SOL side arrives as plain SOL.
  // Jupiter's swaps take and give plain SOL. A SOL deposit into a lending venue sends it out again.
  let native = isSol(pool.a.mint) ? out.a : isSol(pool.b.mint) ? out.b : BigInt(0);
  const push = (g: Group, label: string, where: string) => { groups.push(g); labels.push(label); after.push(where); nativeAfter.push(native); };
  const rem = removeGroup(wallet, pool, amountRaw, out.minA, out.minB);
  push(rem.group, rem.label, `in your wallet as ${atLeast([amt(pool.a, out.minA), amt(pool.b, out.minB)])}`);

  const inUsd = shareUsd(pool, amountRaw, prices[pool.a.mint]?.usd, prices[pool.b.mint]?.usd);
  const lp = { pool: pool.id, a: side(amt(pool.a, out.minA)), b: side(amt(pool.b, out.minB)), shareUsd: inUsd };
  const inWhole = toWhole(amountRaw, from.decimals);
  if (inp.exitBoth) {
    const leftover = [amt(pool.a, out.a - out.minA), amt(pool.b, out.b - out.minB)].filter((c) => c.raw > BigInt(0));
    return {
      groups, labels, after, nativeAfter, inWhole, swap: null,
      outExpectedRaw: out.a, outMinRaw: out.minA,
      warnings: [`Both coins come back to your wallet: at least ${pretty(toWhole(out.minA, pool.a.decimals))} ${pool.a.symbol} and ${pretty(toWhole(out.minB, pool.b.decimals))} ${pool.b.symbol}.`],
      pool: { lp, leftover: [], inUsd, outUsd: usdOf([amt(pool.a, out.a), amt(pool.b, out.b)], prices), leftUsd: usdOf(leftover, prices) },
    };
  }

  // Each coin that is not the destination coin is swapped into it at its least amount.
  const dest = { mint: to.mint, symbol: to.symbol, decimals: to.decimals };
  const swaps: Swapped[] = [];
  let expected = BigInt(0);
  let least = BigInt(0);
  const leftover: CoinAmt[] = [];
  const waiting = [amt(pool.a, out.minA), amt(pool.b, out.minB)];      // pool coins not yet swapped
  for (const s of ['a', 'b'] as Side[]) {
    const c = coin(pool, s);
    const e = s === 'a' ? out.a : out.b;
    const m = s === 'a' ? out.minA : out.minB;
    if (c.mint === to.mint) { expected += e; least += m; continue; }
    const sw = await jupSwap(inp, c, dest, m);
    swaps.push(sw);
    expected += sw.outRaw;
    least += sw.minRaw;
    leftover.push(amt(c, e - m));
    if (isSol(c.mint)) native -= sw.inRaw;
    if (isSol(to.mint)) native += sw.outRaw;
    waiting[s === 'a' ? 0 : 1] = amt(c, BigInt(0));
    const sofar = least + (s === 'a' && coin(pool, 'b').mint === to.mint ? out.minB : BigInt(0));
    const rest = waiting.filter((x) => x.mint !== to.mint);
    push(sw.group, sw.label, `in your wallet as ${atLeast([...rest, amt(dest, sofar)])}`);
  }

  const entered = await enter(inp, least, isSol(to.mint) ? 'native' : 'token');
  if (entered.group) {
    if (isSol(to.mint)) native -= least;
    push(entered.group, `Put ${pretty(toWhole(least, to.decimals))} ${to.symbol} into ${PROTOCOL_NAME[to.protocol]}`,
      `in ${PROTOCOL_NAME[to.protocol]} as ${pretty(toWhole(least, to.decimals))} ${to.symbol}`);
    leftover.push(amt(dest, expected - least));
  }
  const kept = leftover.filter((c) => c.raw > BigInt(0));
  const warnings = await wsolWarning(inp, groups);
  if (entered.group && swaps.length > 0) {
    warnings.unshift(`The deposit uses the guaranteed least from the pool and the swap, ${pretty(toWhole(least, to.decimals))} ${to.symbol}. Anything above that stays in your wallet.`);
  }
  return {
    groups, labels, after, nativeAfter, warnings, inWhole,
    outExpectedRaw: expected, outMinRaw: least, swap: swapSummary(swaps),
    tooLarge: `Maxxing this pool share to ${destName(to)} takes more steps than one approval can hold. Take both coins out first, then maxx each.`,
    pool: {
      lp, leftover: kept, inUsd,
      outUsd: usdOf([amt(dest, entered.group ? least : expected)], prices),
      leftUsd: usdOf(entered.group ? kept : [], prices),
    },
  };
}
