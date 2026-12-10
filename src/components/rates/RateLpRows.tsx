"use client";

import type { LpPool } from "@/lib/lp-types";
import { CoinLogo } from "@/components/ui/Logo";
import { pct } from "@/lib/client/format";
import { safeUrl, hostOf } from "@/components/pools/credits";
import { feeWindowLine } from "@/components/pools/view";
import { Missing } from "./RateCell";
import { Shell, SizeCell } from "./RateShell";
import type { RateRow } from "./rows";
import { earnWord, lpFeeYield } from "./view";
import { RateAct } from "./RateAct";
import type { Destination } from "@/lib/client/move";

/**
 * A pool row of All rates: "Maxx here" when it carries `move`, else "Go to <place>". A pool never reaches Top
 * yields, suggestions or wallet totals; one that carries `move` appears in "Where to?".
 */
export function LpRows({ r, p, onMoveHere }: { r: RateRow; p: LpPool; onMoveHere?: (to: Destination) => void }) {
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
        {feeWindowLine(p)}{" "}
        Not a guaranteed return.
        {incentives ? ` Incentives of ${pct(p.rewardAprPct as number)} a year are not in the rate.` : ""}
      </p>
      {src || (fees && fees !== src) ? (
        <p className="venue-links">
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
      ) : null}
    </>
  );
  return (
    <Shell
      r={r}
      where={name}
      rate={fy === null ? <Missing kind="reported" /> : <span className="num rate">{pct(fy.pct)}</span>}
      size={<SizeCell n={p.tvlUsd} />}
      act={<RateAct r={r} to={{ kind: "pool", pool: p }} onMoveHere={onMoveHere} />}
      more={more}
    />
  );
}
