import type { RiskFlag } from "@/lib/types";
import { riskTip } from "@/lib/client/tips";
import { Tip } from "./Tip";

/** "Caution" or "Higher risk" for a row, as a tooltip that says what it is about. Nothing for notes alone. */
export function RiskWord({ flags, className }: { flags: RiskFlag[]; className?: string }) {
  const t = riskTip(flags);
  if (!t) return null;
  return (
    <Tip text={t.text} className={`risk-word risk-word-${t.level} ${className ?? ""}`}>
      {t.word}
    </Tip>
  );
}
