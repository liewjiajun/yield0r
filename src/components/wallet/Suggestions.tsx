import type { Holding, Suggestion, Venue } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sprite } from "@/components/ui/Sprite";
import { RiskBadge, sortFlags } from "@/components/ui/RiskBadge";
import { pct, points, usdOrUnknown } from "@/lib/client/format";

interface Props {
  holding: Holding;
  suggestions: Suggestion[];
  byId: Map<string, Venue>;
  onMove: (h: Holding, s: Suggestion, v: Venue) => void;
  busy: boolean;
}

/** Better places for one holding, best first. The worst risk of each place is shown with its sentence. */
export function Suggestions({ holding, suggestions, byId, onMove, busy }: Props) {
  if (suggestions.length === 0) {
    return (
      <p className="sugg-none">
        <Sprite name="ok" scale={2} label="" /> Nothing we list pays more for {holding.token.symbol} right now.
      </p>
    );
  }
  return (
    <ul className="suggs">
      {suggestions.slice(0, 3).map((s) => {
        const v = byId.get(s.venueId);
        if (!v) return null;
        const worst = sortFlags(v.risk)[0];
        return (
          <li key={s.venueId} className="sugg">
            <div className="sugg-text">
              <p>
                <Sprite name="arrow" scale={2} label="" /> <strong>{v.name}</strong> pays{" "}
                <span className="num rate">{pct(v.rate.apy)}</span>, {points(s.apyGain)} more
                {s.extraPerYearUsd !== null ? (
                  <>
                    , about <span className="num money">{usdOrUnknown(s.extraPerYearUsd)}</span> more a year
                  </>
                ) : null}
                .
              </p>
              <p className="muted">{s.note}</p>
              {worst ? (
                <p className="sugg-risk">
                  <RiskBadge level={worst.level} /> <span>{worst.text}</span>
                </p>
              ) : null}
            </div>
            {v.actionable ? (
              <Button onClick={() => onMove(holding, s, v)} disabled={busy}>
                Move it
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
  );
}
