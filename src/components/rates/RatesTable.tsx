"use client";

import type { ReactNode } from "react";
import type { Venue } from "@/lib/types";
import { Sprite } from "@/components/ui/Sprite";
import { RiskList } from "@/components/ui/RiskBadge";
import { RiskWord } from "@/components/ui/RiskWord";
import { Tip, TipMark } from "@/components/ui/Tip";
import { Shell, SizeCell } from "./RateShell";
import { LogoName, TokenLogo } from "@/components/ui/Logo";
import { venueCoin } from "@/lib/client/logos";
import { points } from "@/lib/client/format";
import { TIP } from "@/lib/client/tips";
import { isNew } from "@/lib/client/load";
import { MeanCell, Missing, RateCell } from "./RateCell";
import type { RateRow } from "./rows";
import { earnWord } from "./view";
import { LpRows } from "./RateLpRows";
import { MoveHere } from "./TopYields";
import type { Destination } from "@/lib/client/move";
import "@/components/app/ux.css";

export const STAKING_NOTE = "Staking rewards measured from 60 days of CoinGecko prices.";

function VenueRows({ r, v, onMoveHere }: { r: RateRow; v: Venue; onMoveHere?: (to: Destination) => void }) {
  const unknown = v.rateUnknown === true;
  const name = (
    <a href={v.url} target="_blank" rel="noopener noreferrer">
      <LogoName logo={<TokenLogo token={venueCoin(v)} size={24} />} text={v.name} />
    </a>
  );
  const fresh = isNew(v) ? <Sprite name="new" scale={2} label={`New: the rate rose ${points(v.apyChange1d ?? 0)} in the last day`} /> : null;
  const more = (
    <>
      <p>You earn: {earnWord(r)}</p>
      <p>30 day average: {unknown ? <Missing kind="measured" /> : <MeanCell rate={v.rate} />}</p>
      <p>
        Rate: <span className={`tag tag-${v.rate.method === "measured" ? "measured" : "stated"}`}>{v.rate.method === "measured" ? "measured" : "stated"}</span>{" "}
        {v.rate.source}.
        {v.actionable ? null : (
          <>
            {" "}
            <Tip text={TIP.compareOnly}>Compare only</Tip>.
          </>
        )}
      </p>
      {v.protocol === "lst" ? <p>{STAKING_NOTE}</p> : null}
      <RiskList flags={v.risk} />
      {onMoveHere && v.actionable && v.protocol !== "watch" ? (
        <p>
          <MoveHere to={{ kind: "venue", venue: v }} onMoveHere={onMoveHere} />
        </p>
      ) : null}
    </>
  );
  return (
    <Shell
      r={r}
      where={<>{name}{fresh}</>}
      rate={<RateCell rate={v.rate} unknown={unknown} />}
      size={<SizeCell n={v.tvlUsd} />}
      word={<RiskWord flags={v.risk} className="row-risk" />}
      more={more}
    />
  );
}

/** All rates in one table. On a phone each row becomes stacked lines through CSS alone. */
export function RatesTable({ rows, caption, tail, onMoveHere }: { rows: RateRow[]; caption: string; tail?: ReactNode; onMoveHere?: (to: Destination) => void }) {
  return (
    <table className="rates">
      <caption className="sr">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Where</th>
          <th scope="col">Category</th>
          <th scope="col" className="th-tip">
            Rate
            <TipMark text={TIP.rate} label="What Rate means" />
          </th>
          <th scope="col" className="th-tip">
            Size
            <TipMark text={TIP.size} label="What Size means" />
          </th>
          <th scope="col">
            <span className="sr">Details</span>
          </th>
        </tr>
      </thead>
      {rows.map((r) => (r.kind === "lp" ? <LpRows key={r.id} r={r} p={r.p} onMoveHere={onMoveHere} /> : <VenueRows key={r.id} r={r} v={r.v} onMoveHere={onMoveHere} />))}
      {tail}
    </table>
  );
}
