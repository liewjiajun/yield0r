import type { Venue, YieldsResponse } from "@/lib/types";
import { Marquee } from "@/components/ui/Marquee";
import { Sprite } from "@/components/ui/Sprite";
import { TokenLogo } from "@/components/ui/Logo";
import { venueCoin } from "@/lib/client/logos";
import { clock, pct } from "@/lib/client/format";
import { byRate, type Load } from "@/lib/client/load";

/** Best venue for each coin, highest first, so the ticker does not repeat one coin. */
function topRates(venues: Venue[], n = 8): Venue[] {
  const seen = new Set<string>();
  const out: Venue[] = [];
  for (const v of venues.filter((x) => !x.rateUnknown).sort(byRate)) {
    if (seen.has(v.deposit.symbol + v.protocolName)) continue;
    seen.add(v.deposit.symbol + v.protocolName);
    out.push(v);
    if (out.length === n) break;
  }
  return out;
}

/** The marquee carries the live top rates, each with its source and time. */
export function Ticker({ load, sample = false }: { load: Load<YieldsResponse>; sample?: boolean }) {
  if (load.state !== "ok" || load.data.venues.length === 0) {
    const text =
      load.state === "loading"
        ? "Fetching today's rates..."
        : load.state === "error"
          ? "Rates are unavailable right now. The ticker starts when they load."
          : "No rates came back this time.";
    return (
      <div className="marquee sunken still-line" role="status">
        <div className="marquee-inner">
          <Sprite name="coin" scale={2} label="" />
          <span>{text}</span>
        </div>
      </div>
    );
  }
  const top = topRates(load.data.venues);
  return (
    <Marquee label={`${sample ? "Sample" : "Live"} top rates at ${clock(load.data.at)}`}>
      <span className="tick-head">{sample ? "SAMPLE RATES" : "LIVE RATES"} {clock(load.data.at)}</span>
      {top.map((v) => (
        <span key={v.id} className="tick">
          <TokenLogo token={venueCoin(v)} size={24} fallback={<Sprite name="coin" scale={2} label="" play={false} />} />
          <span>{v.name}</span>
          <span className="num rate">{pct(v.rate.apy)}</span>
          <span className="tick-src">({v.rate.method === "measured" ? "measured" : "stated"}, {v.rate.source})</span>
        </span>
      ))}
    </Marquee>
  );
}
