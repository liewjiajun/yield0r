import type { Holding, Portfolio, Suggestion, Venue } from "@/lib/types";
import { coins, pct, usdOrUnknown, PROTOCOL_NAME } from "@/lib/client/format";
import { PixelIcon } from "@/components/ui/PixelIcon";
import { Suggestions } from "./Suggestions";

interface Props {
  portfolio: Portfolio;
  venues: Venue[];
  onMove: (h: Holding, s: Suggestion, v: Venue) => void;
  busy: boolean;
  canSign: boolean;
}

/** One row per holding: what it is, where it sits, what it earns, and better places for it. */
export function Holdings({ portfolio, venues, onMove, busy, canSign }: Props) {
  const byId = new Map(venues.map((v) => [v.id, v]));
  return (
    <ul className="holdings">
      {portfolio.holdings.map((h) => {
        const sugg = portfolio.suggestions.filter((s) => s.holdingId === h.id);
        const where = h.venueId ? (byId.get(h.venueId)?.protocolName ?? PROTOCOL_NAME[h.protocol]) : PROTOCOL_NAME[h.protocol];
        return (
          <li key={h.id} className="holding raised">
            <div className="hold-top">
              <PixelIcon src={h.token.icon} symbol={h.token.symbol} />
              <div className="hold-what">
                <p className="hold-amt">
                  <span className="num money">
                    {coins(h.amount)} {h.token.symbol}
                  </span>{" "}
                  <span className="muted">in {where}</span>
                </p>
                <p className="hold-val">
                  Worth <span className="num money">{usdOrUnknown(h.usd)}</span> at {h.priceSource} prices.{" "}
                  {h.rateUnknown ? (
                    <>Its rate is not known yet, so it is left out of the yearly total.</>
                  ) : h.currentApy > 0 ? (
                    <>
                      Earns <span className="num rate">{pct(h.currentApy)}</span> a year, about{" "}
                      <span className="num money">{usdOrUnknown(h.earningPerYearUsd)}</span>.
                    </>
                  ) : (
                    <>Earns nothing where it sits.</>
                  )}
                </p>
              </div>
            </div>
            <Suggestions holding={h} suggestions={sugg} byId={byId} onMove={onMove} busy={busy} canSign={canSign} />
          </li>
        );
      })}
    </ul>
  );
}
