"use client";

import { useState } from "react";
import type { Holding, Suggestion, Venue } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sprite } from "@/components/ui/Sprite";
import { RiskWord } from "@/components/ui/RiskWord";
import { pct, points, usdWhole } from "@/lib/client/format";
import "@/components/app/ux.css";

interface Props {
  holding: Holding;
  suggestions: Suggestion[];
  byId: Map<string, Venue>;
  onMove: (h: Holding, s: Suggestion, v: Venue) => void;
  busy: boolean;
  /** False for a pasted address: the button opens a practice plan, so it must not say "Move it". */
  canSign: boolean;
}

const MAX = 3;

/** The coin a move ends in, as a short tag, only when it differs from the coin held. */
export function swapTag(s: Suggestion, v: Venue): string | null {
  if (s.sameAsset) return null;
  const to = v.protocol === "lst" && v.receipt ? v.receipt.symbol : v.deposit.symbol;
  return `swaps to ${to}`;
}

/**
 * Better places for one holding, one line each: where, the rate, the gain a year, a swap tag, the
 * risk word with its reason in a tooltip, and the button. The best shows first; the rest wait behind one button.
 */
export function Suggestions({ holding, suggestions, byId, onMove, busy, canSign }: Props) {
  const [all, setAll] = useState(false);
  const list = suggestions.slice(0, MAX).filter((s) => byId.has(s.venueId));
  if (list.length === 0) {
    return (
      <p className="sugg-none">
        <Sprite name="ok" scale={2} label="" /> Nothing we list pays more for {holding.token.symbol} right now.
      </p>
    );
  }
  const shown = all ? list : list.slice(0, 1);
  const hidden = list.length - shown.length;
  return (
    <>
      <ul className="suggs">
        {shown.map((s) => {
          const v = byId.get(s.venueId) as Venue;
          const swap = swapTag(s, v);
          const where = v.protocol === "lst" ? v.name : v.protocolName;
          return (
            <li key={s.venueId} className="sugg">
              <p className="sugg-text">
                <Sprite name="arrow" scale={2} label="" /> <strong>{where}</strong> pays <span className="num rate">{pct(v.rate.apy)}</span>
                {s.extraPerYearUsd !== null ? (
                  <>
                    , about <span className="num money">{usdWhole(s.extraPerYearUsd)}</span> more a year
                  </>
                ) : (
                  <>, {points(s.apyGain)} more</>
                )}
                {swap ? <span className="tag sugg-swap">{swap}</span> : null}
                <RiskWord flags={v.risk} className="sugg-risk" />
              </p>
              {v.actionable ? (
                <Button onClick={() => onMove(holding, s, v)} disabled={busy}>
                  {canSign ? "Move it" : "Practice run"}
                </Button>
              ) : (
                <a className="btn raised" href={v.url} target="_blank" rel="noopener noreferrer">
                  <span className="btn-label">Look there</span>
                </a>
              )}
            </li>
          );
        })}
      </ul>
      {list.length > 1 ? (
        <div className="ux-more">
          <Button small onClick={() => setAll(!all)} aria-expanded={all}>
            {all ? "Show the best only" : `Show ${hidden} more ${hidden === 1 ? "place" : "places"}`}
          </Button>
        </div>
      ) : null}
    </>
  );
}
