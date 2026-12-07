"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { Family, YieldsResponse } from "@/lib/types";
import { Window } from "@/components/ui/Window";
import { Well } from "@/components/ui/Well";
import { Sprite } from "@/components/ui/Sprite";
import { Button } from "@/components/ui/Button";
import { Notes } from "@/components/ui/Notes";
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
      ? `${sample ? "Sample rates. " : ""}Fetched at ${clock(load.data.at)} (${ago(load.data.at)}). Details names each source.`
      : null;

  function onKey(e: KeyboardEvent, i: number) {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const j = (i + d + FAMILY_TABS.length) % FAMILY_TABS.length;
    setTab(FAMILY_TABS[j].family);
    tabs.current[j]?.focus();
  }

  return (
    <Window title={sample ? "All rates (sample)" : "All rates"} titleId="compare-rates" status={status} className="rates-win">
      {load.state === "loading" ? (
        <div className="tab-panel dark sunken" role="status">
          <span className="sr">Fetching rates.</span>
          <ul aria-hidden="true">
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
      ) : load.state === "error" ? (
        <Well role="alert" className="state">
          <Sprite name="bad" scale={2} label="" />
          <span>The rates could not be loaded. {load.error}</span>
          {onRetry ? <Button onClick={onRetry}>Try again</Button> : null}
        </Well>
      ) : (
        <>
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
          <Notes notes={load.data.warnings} />
        </>
      )}
    </Window>
  );
}
