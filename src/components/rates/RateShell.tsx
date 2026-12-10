"use client";

import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Tip } from "@/components/ui/Tip";
import { usdShort } from "@/lib/client/format";
import { CATEGORY_TIP } from "@/lib/client/tips";
import { Missing } from "./RateCell";
import { CATEGORY_LABEL, type RateRow } from "./rows";
import { categoryOf } from "./view";

export const COLS = 5;

/** Size of a place, or Not reported. Never zero for a missing figure. */
export function SizeCell({ n }: { n: number | null }) {
  return n === null ? <Missing kind="reported" /> : <span className="num">{usdShort(n)}</span>;
}

interface ShellProps {
  r: RateRow;
  where: ReactNode;
  rate: ReactNode;
  size: ReactNode;
  /** "Move here" for a row yield0r can move into. Compare only rows pass nothing. */
  act?: ReactNode;
  more: ReactNode;
}

/** One row: where, category, rate, size, "Move here" when it can be moved into, and Details. Everything else is in Details. */
export function Shell({ r, where, rate, size, act, more }: ShellProps) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const cat = categoryOf(r);
  return (
    <tbody className={r.kind === "lp" ? "venue venue-lp" : "venue"}>
      <tr>
        <th scope="row" className="c-where">
          <span className="where-name">{where}</span>
        </th>
        <td className="c-cat">
          <Tip text={CATEGORY_TIP[cat]}>{CATEGORY_LABEL[cat]}</Tip>
        </td>
        <td className="c-rate">{rate}</td>
        <td className="c-size" data-short="Size">
          {size}
        </td>
        <td className="c-act">
          <span className="row-act">
            {act}
            <Button small onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={bodyId}>
              {open ? "Hide" : "Details"}
              <span className="sr"> for {r.kind === "lp" ? `${r.p.tokenA.symbol} / ${r.p.tokenB.symbol} on ${r.p.dex}` : r.v.name}</span>
            </Button>
          </span>
        </td>
      </tr>
      <tr className="venue-body" id={bodyId} hidden={!open}>
        <td colSpan={COLS}>
          <div className="venue-more">{more}</div>
        </td>
      </tr>
    </tbody>
  );
}
