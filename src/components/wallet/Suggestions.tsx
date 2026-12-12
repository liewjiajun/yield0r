import type { Holding, Suggestion, Venue } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sprite } from "@/components/ui/Sprite";
import { pct, points, usdWhole } from "@/lib/client/format";
import { hasDanger } from "@/components/rates/view";
import "@/components/app/ux.css";

interface Props {
  holding: Holding;
  suggestions: Suggestion[];
  byId: Map<string, Venue>;
  onMove: (h: Holding, s: Suggestion, v: Venue) => void;
  busy: boolean;
  /** False for a pasted address: the button opens a practice plan, so it must not say "Maxx it". */
  canSign: boolean;
}

/** The gain a year in dollars, or the rate gap when the dollars are unknown or round to under $1. */
export function gainWords(s: Pick<Suggestion, "extraPerYearUsd" | "apyGain">): { usd: string | null; gap: string } {
  const usd = s.extraPerYearUsd;
  return { usd: usd !== null && Number.isFinite(usd) && Math.round(usd) >= 1 ? usdWhole(usd) : null, gap: points(s.apyGain) };
}

/** The coin a move ends in, as a short tag, only when it differs from the coin held. */
export function swapTag(s: Suggestion, v: Venue): string | null {
  if (s.sameAsset) return null;
  const to = v.protocol === "lst" && v.receipt ? v.receipt.symbol : v.deposit.symbol;
  return `swaps to ${to}`;
}

/**
 * The best place for one holding on one line: where, the rate, the gain a year, a swap tag and one main
 * button. Every other place is in "Where to?".
 */
export function Suggestions({ holding, suggestions, byId, onMove, busy, canSign }: Props) {
  // The server never suggests a place with a danger flag; the client keeps the same rule without a word on screen.
  const s = suggestions.find((x) => byId.has(x.venueId) && !hasDanger(byId.get(x.venueId) as Venue));
  if (!s) {
    return (
      <p className="sugg-none">
        <Sprite name="ok" scale={2} label="" /> No higher lending or staking rate for {holding.token.symbol} right now.
      </p>
    );
  }
  const v = byId.get(s.venueId) as Venue;
  const swap = swapTag(s, v);
  // A place that takes another coin is named with that coin, so "USDC in Jupiter Lend" is not told "Jupiter Lend pays more".
  const where = v.protocol === "lst" || !s.sameAsset ? v.name : v.protocolName;
  const gain = gainWords(s);
  return (
    <ul className="suggs">
      <li className="sugg">
        <p className="sugg-text">
          <Sprite name="arrow" scale={2} label="" /> <strong>{where}</strong> pays <span className="num rate">{pct(v.rate.apy)}</span>
          {gain.usd ? (
            <>
              , about <span className="num money">{gain.usd}</span> more a year
            </>
          ) : (
            <>, {gain.gap} more</>
          )}
          {swap ? <span className="tag sugg-swap">{swap}</span> : null}
        </p>
        {v.actionable ? (
          <Button onClick={() => onMove(holding, s, v)} disabled={busy}>
            {canSign ? "Maxx it" : "Practice run"}
          </Button>
        ) : (
          <a className="btn raised" href={v.url} target="_blank" rel="noopener noreferrer">
            <span className="btn-label">Look there</span>
          </a>
        )}
      </li>
    </ul>
  );
}
