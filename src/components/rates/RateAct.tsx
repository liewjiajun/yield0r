"use client";

import { ButtonLink } from "@/components/ui/Button";
import { TipMark } from "@/components/ui/Tip";
import { elsewhere } from "@/lib/client/elsewhere";
import type { Destination } from "@/lib/client/move";
import type { RateRow } from "./rows";
import { rowMovable } from "./view";
import { MoveHere } from "./TopYields";
import "./elsewhere.css";

/** "Go to <place>" in a new tab, and a "?" that says the user must do it on that site. */
export function GoElsewhere({ r }: { r: RateRow }) {
  const go = elsewhere(r);
  if (!go) return null;
  return (
    <span className="go-else">
      <ButtonLink href={go.url} className="btn-small">
        {go.label}
        <span className="sr">
          {" "}
          for {r.kind === "lp" ? `${r.p.tokenA.symbol} / ${r.p.tokenB.symbol} on ${r.p.dex}` : r.v.name} (opens in a new tab)
        </span>
      </ButtonLink>
      <TipMark text={go.tip} label={`Why ${go.label.replace(/^Go/, "go")}`} />
    </span>
  );
}

/**
 * The one action on a row of All rates: "Maxx here" for a row yield0r can maxx into, "Go to <place>" for
 * every other row. The row never says in words whether it can be maxxed; the action says it.
 */
export function RateAct({ r, to, onMoveHere }: { r: RateRow; to: Destination; onMoveHere?: (to: Destination) => void }) {
  if (rowMovable(r)) return onMoveHere ? <MoveHere to={to} onMoveHere={onMoveHere} /> : null;
  return <GoElsewhere r={r} />;
}
