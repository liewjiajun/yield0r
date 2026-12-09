"use client";

import { useMemo } from "react";
import type { Holding } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { coins, usdWhole, PROTOCOL_NAME } from "@/lib/client/format";
import { Missing } from "@/components/rates/RateCell";
import type { Destination } from "@/lib/client/move";
import { moversFor, targetName, type Mover } from "@/lib/client/places";
import { Dialog } from "./Dialog";
import { PlaceRow } from "./WhereTo";
import "./where-to.css";

interface Props {
  to: Destination;
  holdings: Holding[];
  onPick: (h: Holding) => void;
  onClose: () => void;
  inline?: boolean;
  sample?: boolean;
  /** Why the last pick could not be planned, in one sentence. */
  error?: string | null;
}

/** The coins a holding is, for its logos: one coin, or the two coins of a pool share. */
const logosOf = (h: Holding) => (h.lp ? [h.lp.a, h.lp.b] : [{ mint: h.token.mint, symbol: h.token.symbol }]);

/** "1,250.5 USDC", or "SOL/USDC pool share" for a pool share. */
export const moverName = (h: Holding) => (h.lp ? `${h.lp.a.symbol}/${h.lp.b.symbol} pool share` : `${coins(h.amount)} ${h.token.symbol}`);

function Group({ head, list, onPick }: { head: string; list: Mover[]; onPick: (h: Holding) => void }) {
  if (list.length === 0) return null;
  return (
    <>
      <h3 className="wt-group">{head}</h3>
      <ul className="wt-list">
        {list.map(({ h }) => (
          <PlaceRow
            key={h.id}
            logos={logosOf(h)}
            name={moverName(h)}
            sub={h.lp ? null : <span>in {PROTOCOL_NAME[h.protocol] ?? h.protocol}</span>}
            rate={<span className="wt-rate">{h.usd === null ? <Missing kind="measured" /> : <span className="num money">{usdWhole(h.usd)}</span>}</span>}
            onPick={() => onPick(h)}
          />
        ))}
      </ul>
    </>
  );
}

/** "Move here" with a wallet loaded: which holding goes to the chosen place. Same kind of coin first. */
export function MoveWhat({ to, holdings, onPick, onClose, inline, sample, error }: Props) {
  const movers = useMemo(() => moversFor(holdings, to), [holdings, to]);
  const title = `Move what? To ${targetName(to)}${sample ? " (sample)" : ""}`;
  return (
    <Dialog title={title} onClose={onClose} inline={inline}>
      {movers.length === 0 ? (
        <p className="wt-none">This wallet has nothing that can move here.</p>
      ) : (
        <>
          <Group head="Same kind of coin" list={movers.filter((m) => m.same)} onPick={onPick} />
          <Group head="Changes what you hold" list={movers.filter((m) => !m.same)} onPick={onPick} />
        </>
      )}
      {error ? (
        <p className="wt-note field-err" role="alert">
          {error}
        </p>
      ) : null}
      <div className="dlg-actions">
        <Button onClick={onClose}>{movers.length === 0 ? "Close" : "Cancel"}</Button>
      </div>
    </Dialog>
  );
}
