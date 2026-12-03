"use client";

import { useState } from "react";
import type { Family, YieldsResponse } from "@/lib/types";
import { Well } from "@/components/ui/Well";
import { Button } from "@/components/ui/Button";
import { FAMILY_TABS, byRate } from "@/lib/client/load";
import { RatesTable } from "./RatesTable";

const FIRST = 10;

/** One tab of rates, highest first. Long lists start with the top ten and a button for the rest. */
export function FamilyRates({ data, family }: { data: YieldsResponse; family: Family }) {
  const [all, setAll] = useState(false);
  const venues = data.venues.filter((v) => v.family === family).sort(byRate);
  const label = FAMILY_TABS.find((t) => t.family === family)?.label ?? family;
  if (venues.length === 0) {
    return (
      <Well role="status" className="state">
        No {label === "Other" ? "other coin" : label} rates came back this time. Try again in a minute.
      </Well>
    );
  }
  const shown = all ? venues : venues.slice(0, FIRST);
  const compare = shown.filter((v) => !v.actionable).length;
  return (
    <>
      {compare > 0 ? (
        <p className="ux-legend">
          Rows marked <span className="tag ux-compare">compare only</span> are listed so you can compare. yield0r cannot move
          you there. Every other row can be a move.
        </p>
      ) : null}
      <RatesTable venues={shown} caption={`${label} rates, highest first`} />
      {venues.length > FIRST ? (
        <div className="more">
          <Button onClick={() => setAll(!all)} aria-expanded={all}>
            {all ? `Show the top ${FIRST}` : `Show all ${venues.length}`}
          </Button>
        </div>
      ) : null}
    </>
  );
}
