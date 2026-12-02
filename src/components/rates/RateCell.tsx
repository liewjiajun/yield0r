import type { Rate } from "@/lib/types";
import { pct } from "@/lib/client/format";

/** A rate with where it came from: "measured" by us from price history, or "stated" by the protocol. */
export function RateCell({ rate, unknown = false }: { rate: Rate; unknown?: boolean }) {
  if (unknown) {
    return (
      <span className="rate-cell">
        <span className="muted">Not measured</span>
        <span className="rate-how">
          <span className="rate-src">The reason is under Risks.</span>
        </span>
      </span>
    );
  }
  const how = rate.method === "measured" ? "measured" : "stated";
  return (
    <span className="rate-cell">
      <span className="num rate">{pct(rate.apy)}</span>
      <span className="rate-how">
        <span className={`tag tag-${how}`}>{how}</span>
        <span className="rate-src">{rate.source}</span>
      </span>
    </span>
  );
}

export function MeanCell({ rate }: { rate: Rate }) {
  if (rate.apy30dMean === null) return <span className="muted">not known</span>;
  return <span className="num rate">{pct(rate.apy30dMean)}</span>;
}
