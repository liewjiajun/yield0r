"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import type { Holding, Venue } from "@/lib/types";
import type { LpPool } from "@/lib/lp-types";
import { Button } from "@/components/ui/Button";
import { CoinLogo } from "@/components/ui/Logo";
import { Tip } from "@/components/ui/Tip";
import { pct } from "@/lib/client/format";
import { TIP } from "@/lib/client/tips";
import { destinationsFor, firstPlaces, groupPlaces, groupSize, placeMatches, type Place, type PlaceCategory } from "@/lib/client/places";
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
      <span className="wt-rate muted">
        {p.rateKind === "fee" ? <Tip text={TIP.notReported}>Not reported</Tip> : <Tip text={TIP.notMeasured}>Not measured</Tip>}
      </span>
    );
  }
  if (p.rateKind === "fee") {
    return (
      <span className="wt-rate wt-fee">
        <span className="num rate">{pct(p.rate)}</span>
        <Tip text={TIP.feeYield}>fee yield</Tip>
      </span>
    );
  }
  return <span className="wt-rate num rate">{pct(p.rate)}</span>;
}

/** One short row: logos, name, the rate at the right and Pick. Under the name, only the tag. */
export function PlaceRow({ logos, name, sub, rate, onPick, label = "Pick" }: { logos: { mint: string; symbol: string }[]; name: string; sub?: ReactNode; rate: ReactNode; onPick: () => void; label?: string }) {
  return (
    <li className="wt-line">
      <span className="pool-logos" aria-hidden="true">
        {logos.map((l) => (
          <CoinLogo key={l.mint} mint={l.mint} symbol={l.symbol} size={24} />
        ))}
      </span>
      <span className="wt-text">
        <strong>{name}</strong>
        {sub ? <span className="wt-sub">{sub}</span> : null}
      </span>
      {rate}
      <Button small onClick={onPick}>
        {label}
        <span className="sr"> {name}</span>
      </Button>
    </li>
  );
}

/** With the All chip, each row also names its kind of place. "Take both coins out" has none. */
function Line({ p, onPick, showCat }: { p: Place; onPick: (p: Place) => void; showCat?: boolean }) {
  const cat = showCat && p.cat !== "wallet" ? <span className="wt-cat">{CAT_WORD[p.cat]}</span> : null;
  const tag = p.tag ? <span className="tag wt-tag">{p.tag}</span> : null;
  const sub = cat || tag ? <>{cat}{tag}</> : null;
  return <PlaceRow logos={p.logos} name={p.name} sub={sub} rate={<Rate p={p} />} onPick={() => onPick(p)} />;
}

/** One group with its small heading. A group with no rows shows nothing at all, not even the heading. */
function Group({ head, list, onPick, showCat }: { head?: string; list: Place[]; onPick: (p: Place) => void; showCat?: boolean }) {
  if (list.length === 0) return null;
  return (
    <>
      {head ? <h3 className="wt-group">{head}</h3> : null}
      <ul className="wt-list">
        {list.map((p) => (
          <Line key={p.id} p={p} onPick={onPick} showCat={showCat} />
        ))}
      </ul>
    </>
  );
}

/** The first step of a move from a holding: every place it can go, same kind of coin first, with chips, a search and a count. */
export function WhereTo({ holding, venues, pools, onPick, onClose, inline, sample, poolsNote, error }: Props) {
  const id = useId();
  const [cat, setCat] = useState<PlaceCategory | "">("");
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const { places } = useMemo(() => destinationsFor(holding, venues, pools), [holding, venues, pools]);
  const found = places.filter((p) => (!cat || p.cat === cat || p.cat === "wallet") && placeMatches(p, q, CAT_WORD[p.cat]));
  const groups = groupPlaces(holding, found);
  const shown = all ? groups : firstPlaces(groups, FIRST_PLACES);
  const title = `Where to? Maxx ${heldWords(holding)}${sample ? " (sample)" : ""}`;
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
        <p className="wt-none">{places.length === 0 ? `yield0r has no place to maxx ${holding.token.symbol} into yet.` : "No place matches. Try All or clear the search."}</p>
      ) : (
        <>
          <Group list={shown.lead} onPick={onPick} showCat={cat === ""} />
          <Group head="Same kind of coin" list={shown.same} onPick={onPick} showCat={cat === ""} />
          <Group head="Changes what you hold" list={shown.change} onPick={onPick} showCat={cat === ""} />
        </>
      )}
      {found.length > groupSize(shown) ? (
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
      {poolsNote ? <p className="wt-note">{poolsNote}</p> : null}
      <div className="dlg-actions">
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Dialog>
  );
}
