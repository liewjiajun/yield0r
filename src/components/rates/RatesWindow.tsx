"use client";

import { useMemo, useState } from "react";
import type { YieldsResponse } from "@/lib/types";
import type { LpResponse } from "@/lib/lp-types";
import { Window } from "@/components/ui/Window";
import { Well } from "@/components/ui/Well";
import { Sprite } from "@/components/ui/Sprite";
import { Button } from "@/components/ui/Button";
import { Notes } from "@/components/ui/Notes";
import { Credit, OUR_WORK } from "@/components/page/Credit";
import { ago, clock } from "@/lib/client/format";
import type { Load } from "@/lib/client/load";
import { ALL_RATES, allRows, type RateFilter } from "./rows";
import { filterRows, rateOptions } from "./view";
import { familyOf } from "./family";
import { RateFilters } from "./RateFilters";
import { RatesTable } from "./RatesTable";

export const FIRST_RATES = 15;

interface Props {
  load: Load<YieldsResponse>;
  /** Liquidity pools, appended when they arrive. Left out (as in /lab) means no pool rows at all. */
  pools?: Load<LpResponse>;
  onRetry?: () => void;
  sample?: boolean;
}

function Skeleton({ rows }: { rows: number }) {
  return (
    <div className="tab-panel dark sunken" role="status">
      <span className="sr">Fetching rates.</span>
      <ul aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="skel-row">
            <span className="skel-block skel-wide" />
            <span className="skel-block" />
            <span className="skel-block" />
            <span className="skel-block" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RatesWindow({ load, pools, onRetry, sample = false }: Props) {
  const status =
    load.state === "ok"
      ? `${sample ? "Sample rates. " : ""}Fetched at ${clock(load.data.at)} (${ago(load.data.at)}). Details names each source.`
      : null;
  return (
    <Window
      title={sample ? "All rates (sample)" : "All rates"}
      titleId="compare-rates"
      status={status}
      className="rates-win"
      credit={<Credit pools={pools !== undefined} note={OUR_WORK} />}
    >
      {load.state === "loading" ? (
        <Skeleton rows={6} />
      ) : load.state === "error" ? (
        <Well role="alert" className="state">
          <Sprite name="bad" scale={2} label="" />
          <span>The rates could not be loaded. {load.error}</span>
          {onRetry ? <Button onClick={onRetry}>Try again</Button> : null}
        </Well>
      ) : (
        <>
          <AllRates data={load.data} pools={pools} />
          <Notes notes={[...load.data.warnings, ...(pools?.state === "ok" ? pools.data.warnings : [])]} />
        </>
      )}
    </Window>
  );
}

function AllRates({ data, pools }: { data: YieldsResponse; pools?: Load<LpResponse> }) {
  const [filter, setFilter] = useState<RateFilter>(ALL_RATES);
  const [all, setAll] = useState(false);
  const lps = pools?.state === "ok" ? pools.data.pools : null;
  const rows = useMemo(() => allRows(data.venues, lps ?? []), [data.venues, lps]);
  const options = useMemo(() => rateOptions(rows), [rows]);
  const found = useMemo(() => filterRows(rows, filter, familyOf), [rows, filter]);
  const shown = all ? found : found.slice(0, FIRST_RATES);
  const waiting = pools?.state === "loading";
  const tail = waiting ? (
    <tbody className="venue lp-wait" role="status">
      <tr>
        <td colSpan={7}>
          <span className="skel-block skel-wide" aria-hidden="true" /> Loading pools...
        </td>
      </tr>
    </tbody>
  ) : null;
  return (
    <>
      <RateFilters value={filter} onChange={setFilter} options={options} found={found.length} total={rows.length} />
      {pools?.state === "error" ? <p className="muted rate-pools-err">Pools could not be loaded, so only lending and staking are listed. {pools.error}</p> : null}
      <div className="tab-panel dark sunken">
        {found.length === 0 && !waiting ? (
          <Well role="status" className="state">
            <span>No rate matches these filters.</span>
            <Button onClick={() => setFilter({ ...ALL_RATES, sort: filter.sort })}>Clear</Button>
          </Well>
        ) : (
          <RatesTable rows={shown} caption="Every rate, highest first unless another order is chosen" tail={tail} />
        )}
        {found.length > FIRST_RATES ? (
          <div className="more">
            <Button onClick={() => setAll(!all)} aria-expanded={all}>
              {all ? `Show the first ${FIRST_RATES}` : `Show all ${found.length}`}
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}
