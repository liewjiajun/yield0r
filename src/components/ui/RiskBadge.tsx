import type { RiskFlag, RiskLevel } from "@/lib/types";

const LETTER: Record<RiskLevel, string> = { info: "i", caution: "!", danger: "X" };
const WORD: Record<RiskLevel, string> = { info: "Note", caution: "Caution", danger: "Danger" };

/** The typographic risk level: i, ! or X in a small bevel box. Always followed by its sentence. */
export function RiskBadge({ level }: { level: RiskLevel }) {
  return (
    <span className={`risk risk-${level}`} title={WORD[level]}>
      <span aria-hidden="true">{LETTER[level]}</span>
      <span className="sr">{WORD[level]}:</span>
    </span>
  );
}

const ORDER: Record<RiskLevel, number> = { danger: 0, caution: 1, info: 2 };

export function sortFlags(flags: RiskFlag[]): RiskFlag[] {
  return [...flags].sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}

/** Every flag as a sentence with its source, worst first. */
export function RiskList({ flags, className }: { flags: RiskFlag[]; className?: string }) {
  if (flags.length === 0) return <p className={`risks-none ${className ?? ""}`}>None of yield0r's checks raised a flag here. That is not the same as no risk.</p>;
  return (
    <ul className={`risks ${className ?? ""}`}>
      {sortFlags(flags).map((f) => (
        <li key={f.code + f.text} className="risk-line">
          <RiskBadge level={f.level} />
          <span>
            {f.text} <span className="src">Source: {f.source}.</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
