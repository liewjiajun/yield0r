"use client";

import { useState } from "react";
import type { Holding, RiskFlag, Suggestion, Venue } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sprite } from "@/components/ui/Sprite";
import { RiskBadge, sortFlags } from "@/components/ui/RiskBadge";
import { LogoName, TokenLogo } from "@/components/ui/Logo";
import { pct, points, usdOrUnknown } from "@/lib/client/format";
import { venueCoin } from "@/lib/client/logos";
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

/**
 * What changes besides the rate. The headline already names the place and the gain, so this line
 * only says whether the coin changes. A change of issuer is always said.
 */
function change(h: Holding, s: Suggestion, v: Venue): string {
  if (s.sameAsset) return "Same coin, no swap.";
  const to = v.protocol === "lst" && v.receipt ? v.receipt.symbol : v.deposit.symbol;
  if (h.token.family === "USD") return `Swaps your ${h.token.symbol} for ${to}, a coin from a different issuer.`;
  return `Swaps your ${h.token.symbol} for ${to}, so you would hold ${to} instead.`;
}

/** The flags not shown on the card. Cautions and dangers are named, never folded into a plain count. */
function more(rest: RiskFlag[]): string {
  const n = (l: RiskFlag["level"]) => rest.filter((f) => f.level === l).length;
  const serious = [n("danger") ? `${n("danger")} danger` : "", n("caution") ? `${n("caution")} caution` : ""].filter(Boolean);
  const notes = `${rest.length} more risk ${rest.length === 1 ? "note" : "notes"}`;
  return `Plus ${notes}${serious.length ? ` (${serious.join(", ")})` : ""}, all listed in the plan.`;
}

/**
 * Better places for one holding. The best shows first; the others wait behind one button so a
 * wallet with many coins stays short. Each place keeps its worst risk sentence on the card.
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
          const [worst, ...rest] = sortFlags(v.risk);
          return (
            <li key={s.venueId} className="sugg">
              <div className="sugg-text">
                <p>
                  <Sprite name="arrow" scale={2} label="" />{" "}
                  <strong>
                    <LogoName logo={<TokenLogo token={venueCoin(v)} size={20} />} text={v.name} />
                  </strong>{" "}
                  pays{" "}
                  <span className="num rate">{pct(v.rate.apy)}</span>, {points(s.apyGain)} more
                  {s.extraPerYearUsd !== null ? (
                    <>
                      , about <span className="num money">{usdOrUnknown(s.extraPerYearUsd)}</span> more a year
                    </>
                  ) : null}
                  .
                </p>
                <p className="muted">{change(holding, s, v)}</p>
                {worst ? (
                  <p className="sugg-risk">
                    <RiskBadge level={worst.level} />{" "}
                    <span>
                      {worst.text}
                      {rest.length > 0 ? <span className="muted"> {more(rest)}</span> : null}
                    </span>
                  </p>
                ) : null}
              </div>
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
