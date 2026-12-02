import type { CSSProperties } from "react";

interface Props {
  /** The text to show, already formatted, e.g. "4.18%" or "$1,250". */
  value: string | null;
  /** Number of cells. Leading cells stay blank so a longer number never shifts the layout. */
  cells: number;
  /** rate: lime digits. money: sun digits. */
  tone: "rate" | "money";
  /** What a screen reader hears. */
  label: string;
}

const DIGITS = "0123456789";

/**
 * A hit counter that counts something real. Each digit sits in its own sunken cell and rolls
 * in 4 steps over 500 ms when it changes (a stepped transform, never eased).
 */
export function Odometer({ value, cells, tone, label }: Props) {
  const chars = (value ?? "").split("");
  const pad = Math.max(0, cells - chars.length);
  const shown: (string | null)[] = [...Array(pad).fill(null), ...chars];
  return (
    <span className={`odo odo-${tone}`}>
      <span className="sr">{value ? `${label}: ${value}` : `${label}: not known yet`}</span>
      <span className="odo-cells" aria-hidden="true">
        {shown.map((c, i) => (
          <OdoCell key={i} char={c} />
        ))}
      </span>
    </span>
  );
}

function OdoCell({ char }: { char: string | null }) {
  const d = char === null ? -1 : DIGITS.indexOf(char);
  if (d < 0) {
    return <span className={char === "%" ? "odo-cell odo-wide sunken" : "odo-cell sunken"}>{char ?? ""}</span>;
  }
  const style = { "--d": d } as CSSProperties;
  return (
    <span className="odo-cell sunken">
      <span className="odo-reel" style={style}>
        {DIGITS.split("").map((x) => (
          <span key={x}>{x}</span>
        ))}
      </span>
    </span>
  );
}
