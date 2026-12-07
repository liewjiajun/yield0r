"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import type { Venue } from "@/lib/types";
import type { LpPool } from "@/lib/lp-types";
import { Sprite } from "@/components/ui/Sprite";
import { RiskBadge, RiskList } from "@/components/ui/RiskBadge";
import { Button } from "@/components/ui/Button";
import { CoinLogo, LogoName, TokenLogo } from "@/components/ui/Logo";
import { venueCoin } from "@/lib/client/logos";
import { usdShort, points, pct } from "@/lib/client/format";
import { isNew } from "@/lib/client/load";
import { safeUrl, hostOf } from "@/components/pools/credits";
import { MeanCell, RateCell } from "./RateCell";
import { CATEGORY_LABEL, type RateRow } from "./rows";
import { categoryOf, earnWord, lpFeeYield, worstLevel } from "./view";
import "@/components/app/ux.css";

export const STAKING_NOTE = "Staking rewards measured from 30 days of CoinGecko prices.";
const COLS = 7;

/** The first line of a row: name and logo; under it, on a phone, the category and what you earn. */
function Where({ name, kind, extra }: { name: ReactNode; kind: string; extra?: ReactNode }) {
  return (
    <>
      <span className="where-name">
        {name}
        {extra}
      </span>
      <span className="where-kind">{kind}</span>
    </>
  );
}

function Shell({ r, where, rate, mean, size, badge, more }: { r: RateRow; where: ReactNode; rate: ReactNode; mean: ReactNode; size: string; badge?: ReactNode; more: ReactNode }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const cat = CATEGORY_LABEL[categoryOf(r)];
  const earn = earnWord(r);
  return (
    <tbody className={r.kind === "lp" ? "venue venue-lp" : "venue"}>
      <tr>
        <th scope="row" className="c-where">
          <Where name={where} kind={`${cat}, ${earn.toLowerCase()}`} />
        </th>
        <td className="c-cat">{cat}</td>
        <td className="c-earn">{earn}</td>
        <td className="c-rate" data-label="Rate">
          {rate}
        </td>
        <td className="c-mean" data-label="30 day average" data-short="30 day">
          {mean}
        </td>
        <td className="c-size num" data-label="Size" data-short="Size">
          {size}
        </td>
        <td className="c-risk">
          <Button small onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={bodyId}>
            {badge}
            {open ? "Hide" : "Details"}
            <span className="sr"> for {r.kind === "lp" ? `${r.p.tokenA.symbol} / ${r.p.tokenB.symbol} on ${r.p.dex}` : r.v.name}</span>
          </Button>
        </td>
      </tr>
      <tr className="venue-body" id={bodyId} hidden={!open}>
        <td colSpan={COLS}>
          <div className="venue-more">{more}</div>
        </td>
      </tr>
    </tbody>
  );
}

function VenueRows({ r, v }: { r: RateRow; v: Venue }) {
  const worst = worstLevel(v.risk);
  const name = (
    <a href={v.url} target="_blank" rel="noopener noreferrer">
      <LogoName logo={<TokenLogo token={venueCoin(v)} size={24} />} text={v.name} />
    </a>
  );
  const fresh = isNew(v) ? <Sprite name="new" scale={2} label={`New: the rate rose ${points(v.apyChange1d ?? 0)} in the last day`} /> : null;
  const more = (
    <>
      <p>
        Rate: <span className={`tag tag-${v.rate.method === "measured" ? "measured" : "stated"}`}>{v.rate.method === "measured" ? "measured" : "stated"}</span>{" "}
        {v.rate.source}.{v.actionable ? null : " Compare only: yield0r cannot move you here."}
      </p>
      {v.protocol === "lst" ? <p>{STAKING_NOTE}</p> : null}
      <RiskList flags={v.risk} />
    </>
  );
  return (
    <Shell
      r={r}
      where={<>{name}{fresh}</>}
      rate={<RateCell rate={v.rate} unknown={v.rateUnknown === true} />}
      mean={v.rateUnknown === true ? <span className="muted">Not known</span> : <MeanCell rate={v.rate} />}
      size={v.tvlUsd === null ? "Not reported" : usdShort(v.tvlUsd)}
      badge={worst ? <RiskBadge level={worst} /> : null}
      more={more}
    />
  );
}

function LpRows({ r, p }: { r: RateRow; p: LpPool }) {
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
  const more = (
    <>
      <p>
        Rate: fee yield from{" "}
        {fy === null
          ? "no fee figure or no pool size, so it is not reported"
          : fy.window === "7d"
            ? "the last 7 days of trading fees over pool size, times 365 over 7"
            : "the last 24 hours of trading fees over pool size, times 365"}
        . Fees go to the whole pool and are shared by everyone in it. Not a guaranteed return.
        {p.feeSource ? ` Fees from ${p.feeSource}.` : ""}
        {p.rewardAprPct !== null && p.rewardAprPct !== undefined && p.rewardAprPct > 0 ? ` Incentives of ${pct(p.rewardAprPct)} a year are not in the rate.` : ""}
      </p>
      <p>Compare only: yield0r cannot put coins in a pool. Pools stay out of Top yields and your wallet totals.</p>
      <p className="venue-links">
        <Link href="/pools">Compare pools</Link>
        {src ? (
          <a href={src} target="_blank" rel="noopener noreferrer">
            See this pool on {hostOf(src)}
          </a>
        ) : null}
        {fees && fees !== src ? (
          <a href={fees} target="_blank" rel="noopener noreferrer">
            Fee source on {hostOf(fees)}
          </a>
        ) : null}
      </p>
    </>
  );
  return (
    <Shell
      r={r}
      where={name}
      rate={fy === null ? <span className="muted">Not reported</span> : <span className="num rate">{pct(fy.pct)}</span>}
      mean={<span className="muted">Not known</span>}
      size={p.tvlUsd === null ? "Not reported" : usdShort(p.tvlUsd)}
      more={more}
    />
  );
}

/** All rates in one table. On a phone each row becomes two lines through CSS alone. */
export function RatesTable({ rows, caption, tail }: { rows: RateRow[]; caption: string; tail?: ReactNode }) {
  return (
    <table className="rates">
      <caption className="sr">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Where</th>
          <th scope="col">Category</th>
          <th scope="col">You earn</th>
          <th scope="col">Rate</th>
          <th scope="col">30 day average</th>
          <th scope="col">Size</th>
          <th scope="col">Risks</th>
        </tr>
      </thead>
      {rows.map((r) => (r.kind === "lp" ? <LpRows key={r.id} r={r} p={r.p} /> : <VenueRows key={r.id} r={r} v={r.v} />))}
      {tail}
    </table>
  );
}
