import type { Holding, Venue } from "@/lib/types";
import { Sprite } from "@/components/ui/Sprite";
import { TokenLogo } from "@/components/ui/Logo";
import { pct, points } from "@/lib/client/format";

/** Where the money earns now, in plain words. */
function fromName(h: Holding): string {
  if (h.protocol === "lst") return `Your staked ${h.token.symbol}`;
  if (h.protocol === "wallet") return `Your ${h.token.symbol} in your wallet`;
  return `Your ${h.token.symbol} on ${h.protocol === "kamino-lend" ? "Kamino Lend" : "Jupiter Lend"}`;
}

/** The two rates side by side, so the reason for the move is on screen in every phase. */
export function MoveRates({ holding, venue }: { holding: Holding; venue: Venue }) {
  const coin = venue.protocol === "lst" && venue.receipt ? venue.receipt : venue.deposit;
  const now = holding.rateUnknown ? null : holding.currentApy;
  const gain = now === null ? null : venue.rate.apy - now;
  return (
    <div className="mv-rates dark">
      <p className="mv-rate">
        <span className="mv-rate-k">{fromName(holding)} earns</span>
        <span className="logo-amt">
          <TokenLogo token={holding.token} size={24} />
          <span className="num rate">{now === null ? "not measured" : pct(now)}</span>
        </span>
      </p>
      <Sprite name="arrow" scale={2} label="moves to" />
      <p className="mv-rate">
        <span className="mv-rate-k">{venue.protocol === "lst" ? `${coin.symbol} staking` : venue.name} earns</span>
        <span className="logo-amt">
          <TokenLogo token={coin} size={24} />
          <span className="num rate">{pct(venue.rate.apy)}</span>
        </span>
      </p>
      {gain !== null && gain > 0 ? <p className="mv-gain"><span className="num">{points(gain)}</span> more a year</p> : null}
    </div>
  );
}
