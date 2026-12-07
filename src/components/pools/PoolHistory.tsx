"use client";

// 30 finished UTC days of one pool's price and volume, fetched only when the button is pressed.
// Read only research data. The price is one coin's price in USD as traded in this pool, and the volume
// is the pool's USD volume. Neither is the return of a pool position.
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Well } from "@/components/ui/Well";
import { getJson } from "@/lib/client/load";
import { usdShort } from "@/lib/client/format";
import type { LpCandle, LpCandleResult } from "@/lib/server/lp-candles";
import "./pool-history.css";

type State = { s: "idle" } | { s: "loading" } | { s: "error"; error: string } | { s: "ok"; data: LpCandleResult };

/** USD with six significant figures, so a coin at $0.0000123 keeps its digits and $68.74 stays short. */
function price(n: number): string {
  const sig = n >= 1000 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 6 };
  return `$${n.toLocaleString("en-US", sig)}`;
}

function volume(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

function day(d: string, year = false): string {
  const t = Date.parse(`${d}T00:00:00Z`);
  if (!Number.isFinite(t)) return d;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
}

function fetchedAt(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "at an unknown time";
  return `${new Date(t).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

const SLOT = 10;            // chart units per day
const PRICE_H = 160;
const VOL_H = 64;

/** Every UTC day of the window, oldest first, including days with no candle. */
function windowDays(data: LpCandleResult): string[] {
  const days: string[] = [];
  for (let t = Date.parse(`${data.from}T00:00:00Z`); Number.isFinite(t) && days.length < data.daysInWindow; t += 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

function Chart({ data }: { data: LpCandleResult }) {
  const days = windowDays(data);
  const at = new Map(data.candles.map((c) => [c.day, c]));
  const hi = Math.max(...data.candles.map((c) => c.high));
  const lo = Math.min(...data.candles.map((c) => c.low));
  const vmax = Math.max(...data.candles.map((c) => c.volumeUsd));
  const y = (v: number) => (hi === lo ? PRICE_H / 2 : 2 + ((hi - v) / (hi - lo)) * (PRICE_H - 4));
  const w = days.length * SLOT;
  const first = data.candles[0];
  const last = data.candles[data.candles.length - 1];
  const unit = data.baseLabel;
  const priceLabel =
    `Daily price of 1 ${unit} in USD in this pool, ${day(data.from)} to ${day(data.to)}, UTC days. ` +
    `Close ${price(first.close)} on ${day(first.day)}, close ${price(last.close)} on ${day(last.day)}. ` +
    `Lowest ${price(lo)}, highest ${price(hi)}. ${data.missingDays.length} days have no candle and are left blank.`;
  const volLabel = `Daily USD volume of this pool. Largest day ${usdShort(vmax)}. Days with no candle have no bar.`;
  return (
    <figure className="ph-figure">
      <figcaption className="ph-cap">
        Price of 1 {unit} in USD: open, high, low and close for each UTC day (bar from low to high, left tick open, right tick close).
      </figcaption>
      <p className="ph-scale num">Top {price(hi)}</p>
      <svg className="ph-svg ph-price" viewBox={`0 0 ${w} ${PRICE_H}`} preserveAspectRatio="none" role="img" aria-label={priceLabel} shapeRendering="crispEdges">
        {days.map((d, i) => {
          const c = at.get(d);
          if (!c) return null;
          const x = i * SLOT;
          return (
            <g key={d} className="ph-ohlc">
              <line x1={x + 5} x2={x + 5} y1={y(c.high)} y2={y(c.low)} vectorEffect="non-scaling-stroke" />
              <line x1={x + 1} x2={x + 5} y1={y(c.open)} y2={y(c.open)} vectorEffect="non-scaling-stroke" />
              <line x1={x + 5} x2={x + 9} y1={y(c.close)} y2={y(c.close)} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
      </svg>
      <p className="ph-scale num">Bottom {price(lo)}</p>
      <p className="ph-scale">
        Pool volume in USD per UTC day, tallest bar <span className="num">{usdShort(vmax)}</span>
      </p>
      <svg className="ph-svg ph-vol" viewBox={`0 0 ${w} ${VOL_H}`} preserveAspectRatio="none" role="img" aria-label={volLabel} shapeRendering="crispEdges">
        {vmax > 0
          ? days.map((d, i) => {
              const c = at.get(d);
              if (!c || c.volumeUsd <= 0) return null;
              const h = Math.max(2, (c.volumeUsd / vmax) * (VOL_H - 2));
              return <rect key={d} className="ph-bar" x={i * SLOT + 2} width={6} y={VOL_H - h} height={h} />;
            })
          : null}
        <line className="ph-base" x1={0} x2={w} y1={VOL_H - 1} y2={VOL_H - 1} vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="ph-dates num">
        <span>{day(data.from)}</span>
        <span>{day(data.to)} (UTC days)</span>
      </p>
    </figure>
  );
}

function Row({ d, c, unit }: { d: string; c: LpCandle | undefined; unit: string }) {
  return (
    <tr className={c ? undefined : "ph-gap"}>
      <th scope="row" className="num">{day(d)}</th>
      {c ? (
        <>
          <td className="num money">{price(c.close)}</td>
          <td className="num ph-vol-cell">{volume(c.volumeUsd)}</td>
          <td className="num ph-ohl">
            open {price(c.open)}, high {price(c.high)}, low {price(c.low)}
          </td>
        </>
      ) : (
        <td colSpan={3} className="ph-gap-cell">No candle from GeckoTerminal. Not counted as zero {unit} or $0 volume.</td>
      )}
    </tr>
  );
}

/** The loaded history. Exported for tests and for a parent that already has the data. */
export function PoolHistoryView({ data, onReload }: { data: LpCandleResult; onReload?: () => void }) {
  if (data.candles.length === 0) {
    return (
      <Well role="status" className="state ph">
        <span>
          GeckoTerminal has no finished daily candles for this pool from {day(data.from)} to {day(data.to)} (UTC). Nothing is shown rather
          than zeros.{" "}
          <a href={data.sourceUrl} target="_blank" rel="noopener noreferrer">
            Pool data by GeckoTerminal
          </a>
        </span>
      </Well>
    );
  }
  const at = new Map(data.candles.map((c) => [c.day, c]));
  const days = windowDays(data);
  const first = data.candles[0];
  const last = data.candles[data.candles.length - 1];
  const change = ((last.close - first.close) / first.close) * 100;
  const total = data.candles.reduce((s, c) => s + c.volumeUsd, 0);
  const unit = data.baseLabel;
  return (
    <Well className="ph">
      <p className="ph-lead">
        Price of 1 {unit} as traded in this pool, in USD, and the pool&apos;s USD volume, for the {data.daysInWindow} finished UTC days{" "}
        {day(data.from, true)} to {day(data.to, true)}. Today (UTC) is left out until it ends.
      </p>
      {data.partial ? (
        <p className="state warn ph-note">
          <span>
            Partial history: {data.candles.length} of {data.daysInWindow} days have a candle. The other {data.missingDays.length} had no swaps
            recorded, or the pool was not tracked yet. They are left blank, not filled with zeros.
          </span>
        </p>
      ) : null}
      {data.stale ? (
        <p className="state warn ph-note">
          <span>
            This is an older copy, fetched {fetchedAt(data.at)}. The refresh failed: {data.staleReason ?? "unknown reason"}
          </span>
        </p>
      ) : null}
      <dl className="ph-facts">
        <div>
          <dt>Close on {day(first.day)}</dt>
          <dd className="num money">{price(first.close)}</dd>
        </div>
        <div>
          <dt>Close on {day(last.day)}</dt>
          <dd className="num money">{price(last.close)}</dd>
        </div>
        <div>
          <dt>{unit} price change between them</dt>
          <dd className="num">{`${change >= 0 ? "+" : ""}${change.toFixed(2)}%`}</dd>
        </div>
        <div>
          <dt>Pool volume over the {data.candles.length} days with a candle</dt>
          <dd className="num money">{usdShort(total)}</dd>
        </div>
      </dl>
      <p className="ph-note ph-not">
        This is the price of {unit}, not the return of a pool position. Fees, rewards and what price moves do to a position in this pool are
        not in these numbers.
      </p>
      <Chart data={data} />
      <p className="ph-source">
        <a href={data.sourceUrl} target="_blank" rel="noopener noreferrer">
          Pool data by GeckoTerminal
        </a>
        {data.via === "CoinGecko API (onchain)" ? " (through the CoinGecko API)" : ""}. Fetched {fetchedAt(data.at)}.
        {data.rejectedRows > 0 ? ` ${data.rejectedRows} rows from the source were left out because their numbers were missing or did not add up.` : ""}
      </p>
      <details className="ph-more">
        <summary>Daily numbers, all {data.daysInWindow} UTC days</summary>
        <table className="ph-table">
          <caption>
            Newest first. Prices are USD per 1 {unit}: close, then open, high and low. Volume is the pool&apos;s USD volume that UTC day.
          </caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Close</th>
              <th scope="col">Volume</th>
              <th scope="col">Open, high, low</th>
            </tr>
          </thead>
          <tbody>
            {days
              .slice()
              .reverse()
              .map((d) => (
                <Row key={d} d={d} c={at.get(d)} unit={unit} />
              ))}
          </tbody>
        </table>
      </details>
      {onReload ? (
        <div className="ph-again">
          <Button small onClick={onReload}>
            Check again
          </Button>
        </div>
      ) : null}
    </Well>
  );
}

/** A button that fetches one pool's 30 day price and volume history when pressed. Nothing is fetched before. */
export default function PoolHistory({ address, symbol }: { address: string; symbol: string }) {
  const [state, setState] = useState<State>({ s: "idle" });
  const ctl = useRef<AbortController | null>(null);
  const regionId = useId();

  useEffect(() => () => ctl.current?.abort(), []);

  const load = () => {
    if (state.s === "loading") return;
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setState({ s: "loading" });
    getJson<LpCandleResult>(`/api/lps/${encodeURIComponent(address)}/history`, undefined, c.signal).then(
      (data) => {
        if (!c.signal.aborted) setState({ s: "ok", data });
      },
      (e: unknown) => {
        if (c.signal.aborted) return;
        setState({ s: "error", error: e instanceof Error ? e.message : "The price history could not be loaded." });
      },
    );
  };

  const label = symbol.trim() || "coin";
  return (
    <div className="ph-wrap">
      {state.s === "idle" ? (
        <Button small onClick={load} aria-controls={regionId}>
          Show 30 day {label} price and volume
        </Button>
      ) : null}
      <div id={regionId} aria-live="polite">
        {state.s === "loading" ? (
          <Well role="status" className="state ph">
            <span>Fetching 30 days of {label} prices and volume for this pool from GeckoTerminal.</span>
          </Well>
        ) : null}
        {state.s === "error" ? (
          <Well role="alert" className="state ph">
            <span>{state.error}</span>
            <Button small onClick={load}>
              Try again
            </Button>
          </Well>
        ) : null}
        {state.s === "ok" ? <PoolHistoryView data={state.data} onReload={load} /> : null}
      </div>
    </div>
  );
}
