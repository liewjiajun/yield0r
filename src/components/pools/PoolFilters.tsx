"use client";

import { useId } from "react";
import type { LpPool } from "@/lib/lp-types";
import { Button } from "@/components/ui/Button";
import { KIND_LABEL, NO_FILTER, ORDER_LABEL, dexOptions, isFiltered, type PoolFilter, type PoolKind, type PoolOrder } from "./view";

interface Props {
  pools: LpPool[];
  value: PoolFilter;
  onChange: (f: PoolFilter) => void;
  /** How many pools pass the filters. */
  found: number;
}

const KINDS: PoolKind[] = ["full", "concentrated", "other"];
const ORDERS: PoolOrder[] = ["fee", "liquidity", "volume", "pair"];

/** Search and order up front; exchange and design behind "More filters". Every control has a visible label and a 44px target. */
export function PoolFilters({ pools, value, onChange, found }: Props) {
  const id = useId();
  const dexes = dexOptions(pools);
  const set = (part: Partial<PoolFilter>) => onChange({ ...value, ...part });
  return (
    <div className="pool-filters" role="search" aria-label="Filter pools">
      <div className="pool-filter pool-filter-q">
        <label htmlFor={`${id}-q`}>Find a coin, pair or exchange</label>
        <input
          id={`${id}-q`}
          className="field sunken"
          type="search"
          value={value.q}
          placeholder="SOL, JitoSOL / SOL, Orca"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => set({ q: e.target.value })}
        />
      </div>
      <div className="pool-filter">
        <label htmlFor={`${id}-order`}>Order</label>
        <select id={`${id}-order`} className="field sunken" value={value.order} onChange={(e) => set({ order: e.target.value as PoolOrder })}>
          {ORDERS.map((o) => (
            <option key={o} value={o}>
              {ORDER_LABEL[o]}
            </option>
          ))}
        </select>
      </div>
      <details className="fold pool-filter-more">
        <summary>
          <span className="fold-label">More filters</span>
        </summary>
        <div className="pool-filter-extra">
          <div className="pool-filter">
            <label htmlFor={`${id}-dex`}>Exchange</label>
            <select id={`${id}-dex`} className="field sunken" value={value.dex} onChange={(e) => set({ dex: e.target.value })}>
              <option value="">All exchanges ({pools.length})</option>
              {dexes.map((d) => (
                <option key={d.dex} value={d.dex}>
                  {d.dex} ({d.n})
                </option>
              ))}
            </select>
          </div>
          <div className="pool-filter">
            <label htmlFor={`${id}-kind`}>Pool design</label>
            <select id={`${id}-kind`} className="field sunken" value={value.kind} onChange={(e) => set({ kind: e.target.value as PoolKind | "" })}>
              <option value="">Every design</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </details>
      <p className="pool-count" role="status" aria-live="polite">
        {found} of {pools.length} {pools.length === 1 ? "pool matches" : "pools match"}.
        {isFiltered(value) ? (
          <>
            {" "}
            <Button small onClick={() => onChange({ ...NO_FILTER, order: value.order })}>
              Clear filters
            </Button>
          </>
        ) : null}
      </p>
    </div>
  );
}
