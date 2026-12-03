import type { Venue } from "@/lib/types";
import { Sprite } from "@/components/ui/Sprite";
import { RiskList } from "@/components/ui/RiskBadge";
import { LogoName, TokenLogo } from "@/components/ui/Logo";
import { venueCoin } from "@/lib/client/logos";
import { usdShort, points } from "@/lib/client/format";
import { isNew } from "@/lib/client/load";
import { MeanCell, RateCell } from "./RateCell";
import "@/components/app/ux.css";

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
      <tbody>
        {venues.map((v) => (
          <tr key={v.id}>
            <th scope="row" className="c-where">
              <span className="where-name">
                <a href={v.url} target="_blank" rel="noopener noreferrer">
                  <LogoName logo={<TokenLogo token={venueCoin(v)} size={24} />} text={v.name} />
                </a>
                {isNew(v) ? (
                  <Sprite name="new" scale={2} label={`New: the rate rose ${points(v.apyChange1d ?? 0)} in the last day`} />
                ) : null}
                {v.actionable ? null : (
                  <span className="tag ux-compare">
                    compare only<span className="sr">: yield0r cannot move you here</span>
                  </span>
                )}
              </span>
            </th>
            <td className="c-rate" data-label="Rate">
              <RateCell rate={v.rate} unknown={v.rateUnknown === true} />
            </td>
            <td className="c-mean" data-label="30 day average">
              <MeanCell rate={v.rate} />
            </td>
            <td className="c-size num" data-label="Deposited">
              {usdShort(v.tvlUsd)}
            </td>
            <td className="c-risk">
              <RiskList flags={v.risk} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
