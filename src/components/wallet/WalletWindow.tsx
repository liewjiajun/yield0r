import type { ReactNode } from "react";
import type { Holding, Portfolio, Suggestion, Venue } from "@/lib/types";
import { Window } from "@/components/ui/Window";
import { Credit } from "@/components/page/Credit";
import { Well } from "@/components/ui/Well";
import { Sprite } from "@/components/ui/Sprite";
import { Button } from "@/components/ui/Button";
import { ago, shortAddress, usdOrUnknown } from "@/lib/client/format";
import type { Load } from "@/lib/client/load";
import { Holdings } from "./Holdings";

export type WalletMode = "wallet" | "watch";

interface Props {
  /** Null until a wallet connects or an address is pasted. */
  address: string | null;
  mode: WalletMode | null;
  load: Load<Portfolio> | null;
  venues: Venue[];
  picker: ReactNode;
  onMove: (h: Holding, s: Suggestion, v: Venue) => void;
  onForget: () => void;
  onRetry: () => void;
  busy: boolean;
  sample?: boolean;
  /** Whether a move can be signed here. Defaults to a connected wallet; a pasted address only gets practice runs. */
  canSign?: boolean;
  /** Notes already shown under All rates. The wallet list leaves these out instead of repeating them. */
  shared?: string[];
}

export function WalletWindow(p: Props) {
  const title = p.sample ? "Your wallet (sample)" : "Your wallet";
  if (!p.address || !p.load) {
    return (
      <Window title={title} titleId="wallet-h" className="wallet-win">
        {p.picker}
      </Window>
    );
  }
  const who = p.mode === "watch" ? "Watching" : "Connected to";
  const status = p.load.state === "ok" ? `${p.sample ? "Sample wallet. " : ""}Read ${ago(p.load.data.at)}.` : null;
  return (
    <Window title={title} titleId="wallet-h" className="wallet-win" status={status} credit={p.load.state === "ok" && p.load.data.holdings.length > 0 ? <Credit /> : null}>
      <div className="wallet-head">
        <p>
          {who} <span className="num">{shortAddress(p.address)}</span>
          {p.mode === "watch" ? <span className="tag tag-watch">practice runs only</span> : null}
        </p>
        <Button small onClick={p.onForget}>
          {p.mode === "watch" ? "Look at another" : "Disconnect"}
        </Button>
      </div>
      <WalletBody {...p} load={p.load} />
    </Window>
  );
}

function WalletBody(p: Props & { load: Load<Portfolio> }) {
  const { load } = p;
  if (load.state === "loading") {
    return (
      <Well role="status" className="state">
        <Sprite name="coin" scale={4} label="" />
        <span>Reading this wallet. The first look can take a minute.</span>
      </Well>
    );
  }
  if (load.state === "error") {
    return (
      <Well role="alert" className="state">
        <Sprite name="bad" scale={2} label="" />
        <span>This wallet could not be read. {load.error}</span>
        <Button onClick={p.onRetry}>Try again</Button>
      </Well>
    );
  }
  const pf = load.data;
  const shared = new Set(p.shared ?? []);
  const own = pf.warnings.filter((w) => !shared.has(w));
  const repeated = pf.warnings.length - own.length;
  if (pf.holdings.length === 0) {
    return (
      <Well role="status" className="state">
        <span>
          This wallet holds none of the coins yield0r tracks yet.
          {pf.otherTokens > 0 ? ` It holds ${pf.otherTokens} other ${pf.otherTokens === 1 ? "coin" : "coins"} we cannot rate.` : ""}
        </span>
      </Well>
    );
  }
  return (
    <>
      <p className="wallet-sum">
        Worth <span className="num money">{usdOrUnknown(pf.totalUsd)}</span> in coins we track. {pf.earningPerYearUsd === 0 ? (
          <>Earning nothing where it sits now</>
        ) : (
          <>
            Earning about <span className="num money">{usdOrUnknown(pf.earningPerYearUsd)}</span> a year where it sits now
          </>
        )}
        {pf.bestPerYearUsd !== null && pf.earningPerYearUsd !== null && pf.bestPerYearUsd > pf.earningPerYearUsd ? (
          <>
            , or about <span className="num money">{usdOrUnknown(pf.bestPerYearUsd)}</span> with the best move for each coin
          </>
        ) : null}
        .
      </p>
      <Holdings portfolio={pf} venues={p.venues} onMove={p.onMove} busy={p.busy} canSign={p.canSign ?? p.mode === "wallet"} />
      {own.length > 0 ? (
        <Well role="status" className="state warn">
          <p>Notes on this wallet:</p>
          <ul className="dots">
            {own.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          {repeated > 0 ? <p>The notes on the data sources are under All rates.</p> : null}
        </Well>
      ) : repeated > 0 ? (
        <p className="muted">The notes on the data sources are under All rates.</p>
      ) : null}
      {pf.otherTokens > 0 ? (
        <p className="muted">
          {pf.otherTokens} other {pf.otherTokens === 1 ? "coin is" : "coins are"} in this wallet that yield0r does not track yet.
        </p>
      ) : null}
    </>
  );
}
