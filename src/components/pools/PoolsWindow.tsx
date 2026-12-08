"use client";

import { useState } from "react";
import type { LpResponse } from "@/lib/lp-types";
import type { Load } from "@/lib/client/load";
import { Window } from "@/components/ui/Window";
import { Well } from "@/components/ui/Well";
import { Sprite } from "@/components/ui/Sprite";
import { Button } from "@/components/ui/Button";
import { Notes } from "@/components/ui/Notes";
import { TipMark } from "@/components/ui/Tip";
import { TIP } from "@/lib/client/tips";
import { ago } from "@/lib/client/format";
import { Credit } from "@/components/page/Credit";
import { poolCredits } from "./credits";
import { PoolRow } from "./PoolRow";
import { PoolFilters } from "./PoolFilters";
import { FEE_WINDOW, NO_FILTER, ORDER_LABEL, applyFilter, isFiltered, stamp, type PoolFilter } from "./view";
import "@/components/app/ux.css";
import "./pools.css";

export const FIRST_POOLS = 12;

interface Props {
  load: Load<LpResponse>;
  onRetry?: () => void;
  /** The time "ago" is counted from. Only tests pass it, so their output does not depend on the clock. */
  now?: number;
}

/** One line saying what the page is, and the rest one click away. */
function Reading({ movable }: { movable: boolean }) {
  return (
    <div className="pool-intro">
      <p>
        {movable
          ? "For comparison only, except pools whose Details say you can move into them."
          : "For comparison only: yield0r cannot put coins in a pool."}
      </p>
      <details className="fold">
        <summary>
          <span className="fold-label">How to read these figures</span>
        </summary>
        <ul className="dots">
          <li>These pools are kept out of the rates and wallet totals on the home page.</li>
          <li>{FEE_WINDOW}</li>
          <li>
            Trading fees are paid to the whole pool and shared by everyone in it. They are not your income. A price change is not a
            return either.
          </li>
          <li>Volume is the value of all trades through the pool in 24 hours.</li>
          <li>
            Fee per trade is the pool&apos;s trading fee rate. Trading fees, 24 hours, is what all traders paid the whole pool. One
            person&apos;s part depends on their share of the pool and, for concentrated pools, on their price range.
          </li>
          <li>
            The net return of 30 days in a pool against holding the two coins is not measured: yield0r has no record of positions,
            fees earned or incentives paid. For some full range pools a modelled price effect is shown. It leaves out fees and
            incentives.
          </li>
        </ul>
      </details>
    </div>
  );
}

/** Loading: grey blocks shaped like the rows, and one line for screen readers. */
function Skeleton() {
  return (
    <div className="pool-list dark sunken" role="status">
      <span className="sr">Fetching liquidity pools.</span>
      <ul className="skel" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((i) => (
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

function Credits({ data }: { data: LpResponse }) {
  const credits = poolCredits(data);
  if (credits.length === 0) return null;
  return (
    <span className="pool-credits">
      {credits.map((c, i) => (
        <span key={c.url + c.label}>
          {i > 0 ? " " : null}
          <a href={c.url} target="_blank" rel="noopener noreferrer">
            {c.label}
          </a>
          .
        </span>
      ))}
    </span>
  );
}

function PoolList({ data, onRetry, now }: { data: LpResponse; onRetry?: () => void; now?: number }) {
  const [filter, setFilter] = useState<PoolFilter>(NO_FILTER);
  const [all, setAll] = useState(false);
  if (data.pools.length === 0) {
    return (
      <Well role="status" className="state">
        <span>No pools came back this time.</span>
        {onRetry ? <Button onClick={onRetry}>Check again</Button> : null}
      </Well>
    );
  }
  const found = applyFilter(data.pools, filter);
  const shown = all ? found : found.slice(0, FIRST_POOLS);
  return (
    <>
      <PoolFilters pools={data.pools} value={filter} onChange={setFilter} found={found.length} />
      <div className="pool-list dark sunken">
        {found.length === 0 ? (
          <Well role="status" className="state">
            <span>No pool matches {isFiltered(filter) ? "these filters" : "this search"}.</span>
            <Button onClick={() => setFilter({ ...NO_FILTER, order: filter.order })}>Clear filters</Button>
          </Well>
        ) : (
          <table className="pools">
            <caption className="sr">Liquidity pools, {ORDER_LABEL[filter.order].toLowerCase()}</caption>
            <thead>
              <tr>
                <th scope="col">Pool</th>
                <th scope="col" className="th-tip">
                  Fee yield
                  <TipMark text={TIP.feeYield} label="What Fee yield means" />
                </th>
                <th scope="col" className="th-tip">
                  Liquidity
                  <TipMark text={TIP.liquidity} label="What Liquidity means" />
                </th>
                <th scope="col">Volume, 24h</th>
                <th scope="col" className="th-tip">
                  Incentives
                  <TipMark text={TIP.incentives} label="What Incentives means" />
                </th>
                <th scope="col">
                  <span className="sr">Details</span>
                </th>
              </tr>
            </thead>
            {shown.map((p) => (
              <PoolRow key={p.address} pool={p} now={now} />
            ))}
          </table>
        )}
        {found.length > FIRST_POOLS ? (
          <div className="more">
            <Button onClick={() => setAll(!all)} aria-expanded={all}>
              {all ? `Show the first ${FIRST_POOLS}` : `Show all ${found.length}`}
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}

export function PoolsWindow({ load, onRetry, now }: Props) {
  const status =
    load.state === "ok" ? (
      <>
        List read {stamp(load.data.at) ?? "at an unknown time"} ({ago(load.data.at, now)}). <Credits data={load.data} />
      </>
    ) : null;
  return (
    <Window title="Liquidity pools" titleId="compare-pools" status={status} className="pools-win" credit={<Credit pools />}>
      <Reading movable={load.state === "ok" && load.data.pools.some((x) => x.move)} />
      {load.state === "loading" ? (
        <Skeleton />
      ) : load.state === "error" ? (
        <Well role="alert" className="state">
          <Sprite name="bad" scale={2} label="" />
          <span>The pools could not be loaded. {load.error}</span>
          {onRetry ? <Button onClick={onRetry}>Try again</Button> : null}
        </Well>
      ) : (
        <>
          <PoolList data={load.data} onRetry={onRetry} now={now} />
          <Notes notes={load.data.warnings} />
        </>
      )}
    </Window>
  );
}
