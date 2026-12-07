import type { Rate } from "@/lib/types";
import { pct } from "@/lib/client/format";

/** The rate alone. Whether it was measured or stated, and by whom, is in the row's details. */
export function RateCell({ rate, unknown = false }: { rate: Rate; unknown?: boolean }) {
  if (unknown) return <span className="muted">Not measured</span>;
  return <span className="num rate">{pct(rate.apy)}</span>;
}

export function MeanCell({ rate }: { rate: Rate }) {
  if (rate.apy30dMean === null) return <span className="muted">Not known</span>;
  return <span className="num rate">{pct(rate.apy30dMean)}</span>;
}
