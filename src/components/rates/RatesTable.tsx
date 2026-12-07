"use client";

import { useId, useState } from "react";
import type { Venue } from "@/lib/types";
import { Sprite } from "@/components/ui/Sprite";
import { RiskBadge, RiskList } from "@/components/ui/RiskBadge";
import { Button } from "@/components/ui/Button";
import { LogoName, TokenLogo } from "@/components/ui/Logo";
import { venueCoin } from "@/lib/client/logos";
import { usdShort, points } from "@/lib/client/format";
import { isNew } from "@/lib/client/load";
import { MeanCell, RateCell } from "./RateCell";
import { worstLevel } from "./view";
import "@/components/app/ux.css";

/** One venue: a short row, then its risks and source in a details row hidden until Details is pressed. */
function VenueRows({ v }: { v: Venue }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const worst = worstLevel(v.risk);
  return (
    <tbody className="venue">
      <tr>
        <th scope="row" className="c-where">
          <span className="where-name">
            <a href={v.url} target="_blank" rel="noopener noreferrer">
              <LogoName logo={<TokenLogo token={venueCoin(v)} size={24} />} text={v.name} />
            </a>
            {isNew(v) ? <Sprite name="new" scale={2} label={`New: the rate rose ${points(v.apyChange1d ?? 0)} in the last day`} /> : null}
          </span>
        </th>
        <td className="c-rate" data-label="Rate">
          <RateCell rate={v.rate} unknown={v.rateUnknown === true} />
        </td>
        <td className="c-mean" data-label="30 day average" data-short="30 day">
          <MeanCell rate={v.rate} />
        </td>
        <td className="c-size num" data-label="Size" data-short="Size">
          {usdShort(v.tvlUsd)}
        </td>
        <td className="c-risk">
          <Button small onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={bodyId}>
            {worst ? <RiskBadge level={worst} /> : null}
            {open ? "Hide" : "Details"}
            <span className="sr"> for {v.name}</span>
          </Button>
        </td>
      </tr>
      <tr className="venue-body" id={bodyId} hidden={!open}>
        <td colSpan={5}>
          <div className="venue-more">
            <p>
              Rate: <span className={`tag tag-${v.rate.method === "measured" ? "measured" : "stated"}`}>
                {v.rate.method === "measured" ? "measured" : "stated"}
              </span>{" "}
              {v.rate.source}.
              {v.actionable ? null : " Compare only: yield0r cannot move you here."}
            </p>
            <RiskList flags={v.risk} />
          </div>
        </td>
      </tr>
    </tbody>
  );
}

/** The rates for one family. On a phone each row becomes two lines through CSS alone. */
export function RatesTable({ venues, caption }: { venues: Venue[]; caption: string }) {
  return (
    <table className="rates">
      <caption className="sr">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Where</th>
          <th scope="col">Rate</th>
          <th scope="col">30 day average</th>
          <th scope="col">Size</th>
          <th scope="col">Risks</th>
        </tr>
      </thead>
      {venues.map((v) => (
        <VenueRows key={v.id} v={v} />
      ))}
    </table>
  );
}
