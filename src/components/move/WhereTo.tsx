"use client";

import { useId, useMemo, useState } from "react";
import type { Holding, Venue } from "@/lib/types";
import type { LpPool } from "@/lib/lp-types";
import { Button } from "@/components/ui/Button";
import { CoinLogo } from "@/components/ui/Logo";
import { RiskWord } from "@/components/ui/RiskWord";
import { Tip } from "@/components/ui/Tip";
import { pct } from "@/lib/client/format";
import { CATEGORY_TIP, TIP } from "@/lib/client/tips";
import { dangerLine, destinationsFor, placeMatches, type Place, type PlaceCategory } from "@/lib/client/places";
import { Dialog } from "./Dialog";
import { heldWords } from "./words";
import "./where-to.css";

export const FIRST_PLACES = 8;

const CHIPS: { id: PlaceCategory | ""; label: string }[] = [
  { id: "", label: "All" },
  { id: "lending", label: "Lending" },
  { id: "staking", label: "Liquid staking" },
  { id: "lp", label: "Liquidity pool" },
];

const CAT_WORD: Record<PlaceCategory, string> = { lending: "Lending", staking: "Liquid staking", lp: "Liquidity pool", wallet: "Your wallet" };

interface Props {
  holding: Holding;
  venues: Venue[];
  pools: LpPool[];
  onPick: (p: Place) => void;
  onClose: () => void;
  canSign: boolean;
  inline?: boolean;
  sample?: boolean;
  /** Set while the pool list is still loading or failed, in one plain sentence. */
  poolsNote?: string | null;
  /** Why the last pick could not be planned, in one sentence. */
  error?: string | null;
}

function Rate({ p }: { p: Place }) {
  if (p.rateKind === "none") return null;
  if (p.rate === null) {
    return (
      <span className="muted">
        {p.rateKind === "fee" ? <Tip text={TIP.notReported}>Not reported</Tip> : <Tip text={TIP.notMeasured}>Not measured</Tip>}
      </span>
    );
  }
  if (p.rateKind === "fee") {
    return (
      <span>
        <Tip text={TIP.feeYield}>fee yield</Tip> <span className="num rate">{pct(p.rate)}</span>
      </span>
    );
  }
  return <span className="num rate">{pct(p.rate)}</span>;
}

/** One line per place: logo, name, category word, rate, risk word, tag, and Pick. */
function Line({ p, onPick, label }: { p: Place; onPick: (p: Place) => void; label: string }) {
  return (
    <li className="wt-line">
      <p className="wt-text">
        <span className="pool-logos" aria-hidden="true">
          {p.logos.map((l) => (
            <CoinLogo key={l.mint} mint={l.mint} symbol={l.symbol} size={24} />
          ))}
        </span>
        <strong>{p.name}</strong>
        <span className="wt-cat">{p.cat === "wallet" ? "no swap" : <Tip text={CATEGORY_TIP[p.cat]}>{CAT_WORD[p.cat]}</Tip>}</span>
        <Rate p={p} />
        {p.tag ? <span className="tag wt-tag">{p.tag}</span> : null}
        <RiskWord flags={p.risk} className="wt-risk" />
      </p>
      <Button small onClick={() => onPick(p)}>
        {label}
        <span className="sr"> {p.name}</span>
      </Button>
    </li>
  );
}

/** The first step of a move from a holding: every place it can go, with chips, a search and a count. */
export function WhereTo({ holding, venues, pools, onPick, onClose, canSign, inline, sample, poolsNote, error }: Props) {
  const id = useId();
  const [cat, setCat] = useState<PlaceCategory | "">("");
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const { places, dangerOut } = useMemo(() => destinationsFor(holding, venues, pools), [holding, venues, pools]);
  const found = places.filter((p) => (!cat || p.cat === cat || p.cat === "wallet") && placeMatches(p, q, CAT_WORD[p.cat]));
  const shown = all ? found : found.slice(0, FIRST_PLACES);
  const danger = dangerLine(dangerOut);
  const title = `Where to? Move ${heldWords(holding)}${sample ? " (sample)" : ""}`;
  const pick = canSign ? "Pick" : "Practice run";
  return (
    <Dialog title={title} onClose={onClose} inline={inline}>
      <div className="wt-chips" role="group" aria-label="Kind of place">
        {CHIPS.map((c) => (
          <Button key={c.id || "all"} small className="wt-chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
            {c.label}
          </Button>
        ))}
      </div>
      <div className="wt-find" role="search" aria-label="Find a place">
        <label htmlFor={`${id}-q`}>Search</label>
        <input
          id={`${id}-q`}
          className="field sunken"
          type="search"
          value={q}
          placeholder="JitoSOL, Kamino, SOL/USDC"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setQ(e.target.value)}
        />
        <p className="wt-count" role="status" aria-live="polite">
          <span className="num">{found.length}</span> of <span className="num">{places.length}</span> places
        </p>
      </div>
      {found.length === 0 ? (
        <p className="wt-none">{places.length === 0 ? `yield0r has no place it can move ${holding.token.symbol} to yet.` : "No place matches. Try All or clear the search."}</p>
      ) : (
        <ul className="wt-list">
          {shown.map((p) => (
            <Line key={p.id} p={p} onPick={onPick} label={pick} />
          ))}
        </ul>
      )}
      {found.length > shown.length ? (
        <div className="ux-more">
          <Button small onClick={() => setAll(true)}>
            Show all {found.length}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p className="wt-note field-err" role="alert">
          {error}
        </p>
      ) : null}
      {danger ? <p className="wt-note">{danger}</p> : null}
      {poolsNote ? <p className="wt-note">{poolsNote}</p> : null}
      <div className="dlg-actions">
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Dialog>
  );
}
