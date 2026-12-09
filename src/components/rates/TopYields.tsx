import type { Venue, YieldsResponse } from "@/lib/types";
import type { Load } from "@/lib/client/load";
import { Window } from "@/components/ui/Window";
import { Credit } from "@/components/page/Credit";
import { Well } from "@/components/ui/Well";
import { Button } from "@/components/ui/Button";
import { TokenLogo } from "@/components/ui/Logo";
import { venueCoin } from "@/lib/client/logos";
import { pct } from "@/lib/client/format";
import { RiskWord } from "@/components/ui/RiskWord";
import type { Destination } from "@/lib/client/move";
import { targetName } from "@/lib/client/places";
import { TOP_FAMILIES, TOP_PER_FAMILY, topByFamily } from "./view";
import "@/components/app/ux.css";
import "./best.css";

/** Loading: grey blocks shaped like the rows of both lists. */
function Skeleton() {
  return (
    <div className="best-cols" role="status">
      <span className="sr">Fetching rates.</span>
      {TOP_FAMILIES.map((f) => (
        <div key={f.family} className="best-col" aria-hidden="true">
          <h3 className="best-h">{f.label}</h3>
          <ol className="best-list skel dark sunken">
            {Array.from({ length: TOP_PER_FAMILY }, (_, i) => (
              <li key={i} className="best-row">
                <span className="skel-block skel-wide" />
                <span className="skel-block" />
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

interface Props {
  load: Load<YieldsResponse>;
  onRetry?: () => void;
  /** "Move here" on a row. Left out, the rows have no button. */
  onMoveHere?: (to: Destination) => void;
}

/** The first rates on the page: two short lists, Stables and SOL, of the highest rates yield0r can move you to. */
export function TopYields({ load, onRetry, onMoveHere }: Props) {
  return (
    <Window title="Top yields now" titleId="best-h" className="best-win" credit={<Credit />}>
      <Body load={load} onRetry={onRetry} onMoveHere={onMoveHere} />
    </Window>
  );
}

/** The "Move here" button, the same on Top yields and in the Details of All rates. */
export function MoveHere({ to, onMoveHere }: { to: Destination; onMoveHere: (to: Destination) => void }) {
  return (
    <Button small onClick={() => onMoveHere(to)}>
      Move here<span className="sr"> to {targetName(to)}</span>
    </Button>
  );
}

function Row({ v, onMoveHere }: { v: Venue; onMoveHere?: (to: Destination) => void }) {
  const coin = venueCoin(v);
  return (
    <li className="best-row">
      <TokenLogo token={coin} size={32} />
      <span className="best-where">
        <span className="best-coin">{coin.symbol}</span>
        <span className="best-venue">
          {v.protocolName} <RiskWord flags={v.risk} className="best-risk" />
        </span>
      </span>
      <span className="num rate best-rate">{pct(v.rate.apy)}</span>
      {onMoveHere ? <MoveHere to={{ kind: "venue", venue: v }} onMoveHere={onMoveHere} /> : null}
    </li>
  );
}

function Body({ load, onRetry, onMoveHere }: Props) {
  if (load.state === "loading") return <Skeleton />;
  if (load.state === "error") {
    return (
      <Well role="alert" className="state">
        <span>The rates could not be loaded.</span>
        {onRetry ? <Button onClick={onRetry}>Try again</Button> : null}
      </Well>
    );
  }
  const venues = load.data.venues;
  const lists = TOP_FAMILIES.map((f) => ({ ...f, top: topByFamily(venues, f.family) }));
  if (lists.every((l) => l.top.length === 0)) {
    return (
      <Well role="status" className="state">
        <span>No rates came back this time.</span>
        {onRetry ? <Button onClick={onRetry}>Check again</Button> : null}
      </Well>
    );
  }
  return (
    <div className="best-cols">
      {lists.map(({ top, ...f }) => {
        return (
          <section key={f.family} className="best-col" aria-labelledby={`best-${f.family}`}>
            <h3 className="best-h" id={`best-${f.family}`}>
              {f.label}
            </h3>
            {top.length === 0 ? (
              <p className="best-none">No measured rate right now.</p>
            ) : (
              <ol className="best-list dark sunken" aria-label={`Highest ${f.label} rates now`}>
                {top.map((v) => (
                  <Row key={v.id} v={v} onMoveHere={onMoveHere} />
                ))}
              </ol>
            )}
          </section>
        );
      })}
    </div>
  );
}
