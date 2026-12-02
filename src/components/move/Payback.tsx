import type { BreakEven } from "@/lib/types";
import { RiskBadge } from "@/components/ui/RiskBadge";

const VERDICT: Record<BreakEven["verdict"], { head: string; level: "info" | "caution" | "danger" }> = {
  "worth-it": { head: "Pays back within a month", level: "info" },
  slow: { head: "Pays back slowly", level: "caution" },
  "not-worth-it": { head: "Probably not worth it", level: "danger" },
  unknown: { head: "Payback unknown", level: "caution" },
};

/** The breakEven verdict and its sentences, in a sunken well. */
export function Payback({ be }: { be: BreakEven }) {
  const v = VERDICT[be.verdict];
  return (
    <div className={`payback dark sunken payback-${be.verdict}`}>
      <p className="payback-h">
        <RiskBadge level={v.level} /> {v.head}
      </p>
      <p>{be.text}</p>
    </div>
  );
}
