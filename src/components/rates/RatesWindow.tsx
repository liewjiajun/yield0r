"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { Family, YieldsResponse } from "@/lib/types";
import { Window } from "@/components/ui/Window";
import { Well } from "@/components/ui/Well";
import { Sprite } from "@/components/ui/Sprite";
import { Button } from "@/components/ui/Button";
import { ago, clock } from "@/lib/client/format";
import { FAMILY_TABS, type Load } from "@/lib/client/load";
import { FamilyRates } from "./FamilyRates";

interface Props {
  load: Load<YieldsResponse>;
  onRetry?: () => void;
  sample?: boolean;
}

export function RatesWindow({ load, onRetry, sample = false }: Props) {
  const [tab, setTab] = useState<Family>("USD");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();
  const status =
    load.state === "ok"
      ? `${sample ? "Sample rates. " : ""}Fetched at ${clock(load.data.at)} (${ago(load.data.at)}). Each rate names its source.`
      : null;

  function onKey(e: KeyboardEvent, i: number) {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const j = (i + d + FAMILY_TABS.length) % FAMILY_TABS.length;
    setTab(FAMILY_TABS[j].family);
    tabs.current[j]?.focus();
  }

  return (
    <Window title={sample ? "Top rates today (sample)" : "Top rates today"} titleId="compare-rates" status={status} className="rates-win">
      {load.state === "loading" ? (
        <Well role="status" className="state">
          <Sprite name="hourglass" scale={2} label="" />
          <span>Fetching rates from Jupiter, Kamino, CoinGecko and DefiLlama. This takes up to 8 seconds.</span>
        </Well>
      ) : load.state === "error" ? (
        <Well role="alert" className="state">
          <Sprite name="bad" scale={2} label="" />
          <span>The rates could not be loaded. {load.error}</span>
          {onRetry ? <Button onClick={onRetry}>Try again</Button> : null}
        </Well>
      ) : (
        <>
          {load.data.warnings.length > 0 ? (
            <Well role="status" className="state warn">
              <p>Notes on this list from the data sources:</p>
              <ul className="dots">
                {load.data.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Well>
          ) : null}
          <div className="tabs" role="tablist" aria-label="Kind of coin">
            {FAMILY_TABS.map((t, i) => (
              <button
                key={t.family}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${base}-t-${t.family}`}
                aria-controls={`${base}-p`}
                aria-selected={tab === t.family}
                tabIndex={tab === t.family ? 0 : -1}
                className={tab === t.family ? "tab on" : "tab"}
                onClick={() => setTab(t.family)}
                onKeyDown={(e) => onKey(e, i)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="tab-panel dark sunken" role="tabpanel" id={`${base}-p`} aria-labelledby={`${base}-t-${tab}`}>
            <FamilyRates key={tab} data={load.data} family={tab} />
          </div>
        </>
      )}
    </Window>
  );
}
