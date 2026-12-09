"use client";

import { useId } from "react";
import type { Family } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { FAMILY_TABS } from "@/lib/client/load";
import { CATEGORY_LABEL, MOVE_LABEL, SORT_LABEL, type Category, type RateFilter, type RateSort } from "./rows";
import { clearRateFilter, isRateFiltered } from "./view";

interface Props {
  value: RateFilter;
  onChange: (f: RateFilter) => void;
  options: { cats: Category[]; assets: string[]; venues: string[] };
  found: number;
  total: number;
}

const SORTS: RateSort[] = ["rate", "size"];
const MOVES = ["yes", "no"] as const;

/** One row of compact selects and a search box, a live count, and Clear. Every control has a visible label. */
export function RateFilters({ value, onChange, options, found, total }: Props) {
  const id = useId();
  const set = (part: Partial<RateFilter>) => onChange({ ...value, ...part });
  const select = (key: keyof RateFilter, label: string, all: string, items: { v: string; t: string }[]) => (
    <div className={key === "cat" ? "rate-filter rate-filter-wide" : "rate-filter"}>
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <select id={`${id}-${key}`} className="field sunken" value={value[key]} onChange={(e) => set({ [key]: e.target.value } as Partial<RateFilter>)}>
        {all ? <option value="">{all}</option> : null}
        {items.map((x) => (
          <option key={x.v} value={x.v}>
            {x.t}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <div className="rate-filters" role="search" aria-label="Filter rates">
      {select("cat", "Category", "All", options.cats.map((c) => ({ v: c, t: CATEGORY_LABEL[c] })))}
      {select("fam", "Asset type", "All", FAMILY_TABS.map((t) => ({ v: t.family as Family, t: t.label })))}
      {select("asset", "Asset", "All", options.assets.map((a) => ({ v: a, t: a })))}
      {select("venue", "Protocol", "All", options.venues.map((v) => ({ v, t: v })))}
      {select("move", "Can move", "All", MOVES.map((m) => ({ v: m, t: MOVE_LABEL[m] })))}
      <div className="rate-filter rate-filter-q">
        <label htmlFor={`${id}-q`}>Search</label>
        <input
          id={`${id}-q`}
          className="field sunken"
          type="search"
          value={value.q}
          placeholder="USDC, JitoSOL, Orca"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => set({ q: e.target.value })}
        />
      </div>
      {select("sort", "Sort by", "", SORTS.map((s) => ({ v: s, t: SORT_LABEL[s] })))}
      <p className="rate-count" role="status" aria-live="polite">
        <span>
          <span className="num">{found}</span> of <span className="num">{total}</span> rates
        </span>
        {isRateFiltered(value) ? (
          <Button small onClick={() => onChange(clearRateFilter(value))}>
            Clear
          </Button>
        ) : null}
      </p>
    </div>
  );
}
