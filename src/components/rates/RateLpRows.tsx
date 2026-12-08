"use client";

import Link from "next/link";
import type { LpPool } from "@/lib/lp-types";
import { CoinLogo } from "@/components/ui/Logo";
import { Tip } from "@/components/ui/Tip";
import { pct } from "@/lib/client/format";
import { TIP } from "@/lib/client/tips";
import { safeUrl, hostOf } from "@/components/pools/credits";
import { Missing } from "./RateCell";
import { Shell, SizeCell } from "./RateShell";
import type { RateRow } from "./rows";
import { earnWord, lpFeeYield } from "./view";

/** "You can move into this pool from Your wallet." for a pool that carries `move`; "Compare only." for every other. */
export function MoveMark({ pool }: { pool: LpPool }) {
  if (pool.move) return <Tip text={TIP.canMove}>You can move into this pool from Your wallet.</Tip>;
  return (
    <>
      <Tip text={TIP.compareOnly}>Compare only</Tip>.
    </>
  );
}

/** A pool row of All rates. A pool never reaches Top yields, suggestions or wallet totals; one that carries `move` appears in "Where to?". */
export function LpRows({ r, p }: { r: RateRow; p: LpPool }) {
  const fy = lpFeeYield(p);
  const src = safeUrl(p.sourceUrl);
  const fees = safeUrl(p.feeSourceUrl);
  const name = (
    <span className="where-pair">
      <span className="pool-logos" aria-hidden="true">
        <CoinLogo mint={p.tokenA.mint} symbol={p.tokenA.symbol} size={24} />
        <CoinLogo mint={p.tokenB.mint} symbol={p.tokenB.symbol} size={24} />
      </span>
      <span>
        {p.tokenA.symbol} / {p.tokenB.symbol} on {p.dex}
      </span>
    </span>
  );
  const incentives = p.rewardAprPct !== null && p.rewardAprPct !== undefined && p.rewardAprPct > 0;
  const more = (
    <>
      <p>You earn: {earnWord(r)}</p>
      <p>
        {fy === null
          ? "Fee yield: not reported, because the source gave no fee figure or no pool size."
          : `Fee yield from the last ${fy.window === "7d" ? "7 days" : "24 hours"} of fees over pool size, as a yearly rate.`}{" "}
        Not a guaranteed return. <MoveMark pool={p} />
        {incentives ? ` Incentives of ${pct(p.rewardAprPct as number)} a year are not in the rate.` : ""}
      </p>
      <p className="venue-links">
        <Link href="/pools">Compare pools</Link>
        {src ? (
          <a href={src} target="_blank" rel="noopener noreferrer">
            See this pool on {hostOf(src)}
          </a>
        ) : null}
        {fees && fees !== src ? (
          <a href={fees} target="_blank" rel="noopener noreferrer">
            Fees from {p.feeSource || hostOf(fees)}
          </a>
        ) : null}
      </p>
    </>
  );
  return (
    <Shell
      r={r}
      where={name}
      rate={fy === null ? <Missing kind="reported" /> : <span className="num rate">{pct(fy.pct)}</span>}
      size={<SizeCell n={p.tvlUsd} />}
      more={more}
    />
  );
}
