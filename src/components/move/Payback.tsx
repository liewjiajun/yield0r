import type { BreakEven } from "@/lib/types";

const VERDICT: Record<BreakEven["verdict"], string> = {
  "worth-it": "Pays back quickly",
  slow: "Pays back slowly",
  "not-worth-it": "Probably not worth it",
  unknown: "Payback unknown",
};

/** The breakEven verdict and its sentences, in a sunken well. */
export function Payback({ be }: { be: BreakEven }) {
  return (
    <div className={`payback dark sunken payback-${be.verdict}`}>
      <p className="payback-h">
        {VERDICT[be.verdict]}
      </p>
      <p>{be.text}</p>
    </div>
  );
}
