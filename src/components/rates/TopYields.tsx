import type { YieldsResponse } from "@/lib/types";
import type { Load } from "@/lib/client/load";
import { Window } from "@/components/ui/Window";
import { Credit } from "@/components/page/Credit";
import { Well } from "@/components/ui/Well";
import { Button } from "@/components/ui/Button";
import { TokenLogo } from "@/components/ui/Logo";
import { venueCoin } from "@/lib/client/logos";
import { pct } from "@/lib/client/format";
import { TOP_COUNT, riskWord, topYields } from "./view";
import "@/components/app/ux.css";
import "./best.css";

/** Loading: grey blocks shaped like the rows. */
function Skeleton() {
  return (
    <div className="best-list dark sunken" role="status">
      <span className="sr">Fetching rates.</span>
      <ol className="skel" aria-hidden="true">
        {Array.from({ length: TOP_COUNT }, (_, i) => (
          <li key={i} className="best-row">
            <span className="skel-block skel-wide" />
            <span className="skel-block" />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The first thing on the page: the five highest rates yield0r can move you to, one line each. */
export function TopYields({ load, onRetry }: { load: Load<YieldsResponse>; onRetry?: () => void }) {
  return (
    <Window title="Top yields now" titleId="best-h" className="best-win" credit={<Credit />}>
      <Body load={load} onRetry={onRetry} />
    </Window>
  );
}

function Body({ load, onRetry }: { load: Load<YieldsResponse>; onRetry?: () => void }) {
  if (load.state === "loading") return <Skeleton />;
  if (load.state === "error") {
    return (
      <Well role="alert" className="state">
        <span>The rates could not be loaded.</span>
        {onRetry ? <Button onClick={onRetry}>Try again</Button> : null}
      </Well>
    );
  }
  const top = topYields(load.data.venues);
  if (top.length === 0) {
    return (
      <Well role="status" className="state">
        <span>No rates came back this time.</span>
        {onRetry ? <Button onClick={onRetry}>Check again</Button> : null}
      </Well>
    );
  }
  return (
    <ol className="best-list dark sunken" aria-label="Highest rates now">
      {top.map((v) => {
        const coin = venueCoin(v);
        const word = riskWord(v.risk);
        return (
          <li key={v.id} className="best-row">
            <span className="best-where">
              <TokenLogo token={coin} size={32} />
              <span className="best-coin">{coin.symbol}</span>
              <span className="best-venue">{v.protocolName}</span>
              {word ? <span className="best-risk">{word}</span> : null}
            </span>
            <span className="num rate best-rate">{pct(v.rate.apy)}</span>
          </li>
        );
      })}
    </ol>
  );
}
