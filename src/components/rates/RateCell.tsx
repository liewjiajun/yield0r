import type { Rate } from "@/lib/types";
import { pct } from "@/lib/client/format";
import { TIP } from "@/lib/client/tips";
import { Tip } from "@/components/ui/Tip";

/** A missing figure, in the quiet style, with a tooltip that says why there is no number. Never a zero. */
export function Missing({ kind }: { kind: "measured" | "reported" }) {
  return (
    <span className="muted">
      <Tip text={kind === "measured" ? TIP.notMeasured : TIP.notReported}>{kind === "measured" ? "Not measured" : "Not reported"}</Tip>
    </span>
  );
}

/** The rate alone. Whether it was measured or stated, and by whom, is in the row's details. */
export function RateCell({ rate, unknown = false }: { rate: Rate; unknown?: boolean }) {
  if (unknown) return <Missing kind="measured" />;
  return <span className="num rate">{pct(rate.apy)}</span>;
}

export function MeanCell({ rate }: { rate: Rate }) {
  if (rate.apy30dMean === null) return <Missing kind="reported" />;
  return <span className="num rate">{pct(rate.apy30dMean)}</span>;
}
