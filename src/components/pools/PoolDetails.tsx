"use client";

import type { ReactNode } from "react";
import type { LpPool } from "@/lib/lp-types";
import { ago } from "@/lib/client/format";
import PoolHistory from "@/components/pools/PoolHistory";
import { Tip } from "@/components/ui/Tip";
import { TIP } from "@/lib/client/tips";
import { hostOf, safeUrl } from "./credits";
import { MoveMark } from "@/components/rates/RateLpRows";
import {
  KIND_LABEL, KIND_NOTE, MISSING, count, daysBetween, feeWindowLine, percent, signedPercent, stamp, usdExact, usdPrice, usdSize, vsHolding,
} from "./view";

/** A figure, or "Not reported" in the quiet style when the source did not give one. */
export function Fig({ text, className }: { text: string | null; className?: string }) {
  if (text === null)
    return (
      <span className="pool-missing">
        <Tip text={TIP.notReported}>{MISSING}</Tip>
      </span>
    );
  return <span className={`num ${className ?? ""}`}>{text}</span>;
}

function Fact({ term, children, note }: { term: ReactNode; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="pool-fact">
      <dt>{term}</dt>
      <dd>
        {children}
        {note ? <span className="pool-fact-note">{note}</span> : null}
      </dd>
    </div>
  );
}

/** Where the figures came from and when, with a link to the source's own page. */
function SourceLine({ pool, now }: { pool: LpPool; now?: number }) {
  const link = safeUrl(pool.sourceUrl);
  const when = stamp(pool.at);
  return (
    <p className="pool-src">
      Source: {pool.source || "not named"}, read {when ? `${when} (${ago(pool.at, now)})` : "at a time the source did not give"}.{" "}
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer">
          See this pool on {hostOf(link)}
          <span className="sr"> (opens in a new tab)</span>
        </a>
      ) : null}
    </p>
  );
}

/** 30 days in the pool against holding its two coins. The net return is never measured here. */
function VsHolding({ pool }: { pool: LpPool }) {
  const v = vsHolding(pool);
  return (
    <div className="pool-vs">
      <p className="pool-vs-h">30 days in this pool against holding the two coins</p>
      <p>
        Net return: <span className="pool-missing">Not measured</span>.{" "}
        {v.k === "concentrated" ? (
          <>
            No price range is selected here, so no estimate is available. The range a position uses, and how long the price stays
            inside it, change what it earns and loses.
          </>
        ) : v.k === "other" ? (
          <>The pool design is not identified, so no single model fits it.</>
        ) : (
          <>yield0r has no record of positions, of fees earned by a position or of incentives paid.</>
        )}
      </p>
      {v.k === "modelled" ? (
        <p>
          modelled. Price effect only: <span className="num">{signedPercent(v.c.priceEffectPct)}</span> from {stamp(v.c.startAt)} to{" "}
          {stamp(v.c.endAt)}. This models a full range pool of the constant product kind against holding the same coins. It leaves
          out fees and incentives, so it is not a net return. Source: {v.c.source}.
        </p>
      ) : v.k === "full-none" ? (
        <p>No modelled price effect is available for this pool, so none is shown.</p>
      ) : null}
    </div>
  );
}

/** Everything the row leaves out: design, fees, sources, the comparison with holding, market facts and IDs. */
export function PoolDetails({ pool, now, history }: { pool: LpPool; now?: number; history: boolean }) {
  const a = pool.tokenA.symbol;
  const b = pool.tokenB.symbol;
  const created = stamp(pool.createdAt);
  const age = daysBetween(pool.createdAt, pool.at);
  const fees = safeUrl(pool.feeSourceUrl ?? "");
  const flow = (x: number | null | undefined, y: number | null | undefined) => (
    <>
      <Fig text={count(x)} /> and <Fig text={count(y)} />
    </>
  );
  return (
    <div className="pool-more-body">
      <p className="pool-move">
        <MoveMark pool={pool} />
      </p>
      <dl className="pool-dl">
        <Fact term="Pool design">
          {KIND_LABEL[pool.kind]}. {KIND_NOTE[pool.kind]}
        </Fact>
        <Fact term={<Tip text={TIP.feeYield}>Fee yield</Tip>}>{feeWindowLine(pool)}</Fact>
        <Fact term="Fee per trade">
          <Fig text={percent(pool.poolFeePct, 2)} />
        </Fact>
        <Fact term="Trading fees, 24 hours" note="Paid to the whole pool, not to you.">
          <Fig text={usdExact(pool.fee24hUsd)} />
        </Fact>
        <Fact term={<Tip text={TIP.incentives}>Incentives</Tip>}>
          <Fig text={percent(pool.rewardAprPct, 2)} />
        </Fact>
        <Fact term={`${a} price`}>
          <Fig text={usdPrice(pool.tokenAPriceUsd)} />
        </Fact>
        <Fact term={`${b} price`}>
          <Fig text={usdPrice(pool.tokenBPriceUsd)} />
        </Fact>
        <Fact term={`${a} price change, 24 hours`} note={`The change in the price of ${a}. It is not what providing liquidity earned.`}>
          <Fig text={signedPercent(pool.priceChange24hPct)} />
        </Fact>
        <Fact term="Volume, last hour">
          <Fig text={usdSize(pool.volume1hUsd)} />
        </Fact>
        <Fact term={`Swaps buying and selling ${a}, 24 hours`}>{flow(pool.buys24h, pool.sells24h)}</Fact>
        <Fact term={`Buyers and sellers of ${a}, 24 hours`}>{flow(pool.buyers24h, pool.sellers24h)}</Fact>
        <Fact term="Pool created" note={age !== null ? `${age} ${age === 1 ? "day" : "days"} before this reading.` : undefined}>
          {created ? <span className="num">{created}</span> : <span className="pool-missing">{MISSING}</span>}
        </Fact>
      </dl>
      <VsHolding pool={pool} />
      <dl className="pool-ids">
        <Fact term="Pool ID">
          <code className="pool-id">{pool.address}</code>
        </Fact>
        <Fact term={`${a} coin address`}>
          <code className="pool-id">{pool.tokenA.mint}</code>
        </Fact>
        <Fact term={`${b} coin address`}>
          <code className="pool-id">{pool.tokenB.mint}</code>
        </Fact>
      </dl>
      <SourceLine pool={pool} now={now} />
      {pool.feeSource ? (
        <p className="pool-src">
          Fees and incentives, where reported:{" "}
          {fees ? (
            <a href={fees} rel="noopener noreferrer" target="_blank">
              {pool.feeSource}
            </a>
          ) : (
            pool.feeSource
          )}
          . Read {stamp(pool.feeAt) ?? "at a time the source did not give"}.
        </p>
      ) : null}
      {history ? (
        <div className="pool-history">
          <PoolHistory address={pool.address} symbol={a} />
        </div>
      ) : null}
    </div>
  );
}
