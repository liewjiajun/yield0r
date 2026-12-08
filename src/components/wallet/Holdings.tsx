import type { Holding, Portfolio, Suggestion, Venue } from "@/lib/types";
import { coins, pct, usdWhole, PROTOCOL_NAME } from "@/lib/client/format";
import { TokenLogo } from "@/components/ui/Logo";
import { Missing } from "@/components/rates/RateCell";
import { Suggestions } from "./Suggestions";

interface Props {
  portfolio: Portfolio;
  venues: Venue[];
  onMove: (h: Holding, s: Suggestion, v: Venue) => void;
  busy: boolean;
  canSign: boolean;
}

/** One line per holding: what it is and where, its value, and what it earns. Better places sit under it. */
export function Holdings({ portfolio, venues, onMove, busy, canSign }: Props) {
  const byId = new Map(venues.map((v) => [v.id, v]));
  return (
    <ul className="holdings">
      {portfolio.holdings.map((h) => {
        const sugg = portfolio.suggestions.filter((s) => s.holdingId === h.id);
        const where = h.venueId ? (byId.get(h.venueId)?.protocolName ?? PROTOCOL_NAME[h.protocol]) : PROTOCOL_NAME[h.protocol];
        return (
          <li key={h.id} className="holding raised">
            <p className="hold-line">
              <TokenLogo token={h.token} size={32} />
              <span>
                <span className="num money">
                  {coins(h.amount)} {h.token.symbol}
                </span>{" "}
                in {where} <span aria-hidden="true">·</span> <span className="num money">{usdWhole(h.usd)}</span>{" "}
                <span aria-hidden="true">·</span> earns{" "}
                {h.rateUnknown ? <Missing kind="measured" /> : <span className="num rate">{h.currentApy === 0 ? "0%" : pct(h.currentApy)}</span>}
              </span>
            </p>
            <Suggestions holding={h} suggestions={sugg} byId={byId} onMove={onMove} busy={busy} canSign={canSign} />
          </li>
        );
      })}
    </ul>
  );
}
