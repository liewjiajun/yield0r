import type { ReactNode } from "react";
import type { Holding, Portfolio, Suggestion, Venue } from "@/lib/types";
import { Window } from "@/components/ui/Window";
import { Credit } from "@/components/page/Credit";
import { Well } from "@/components/ui/Well";
import { Sprite } from "@/components/ui/Sprite";
import { Button } from "@/components/ui/Button";
import { Tip } from "@/components/ui/Tip";
import { ago, shortAddress } from "@/lib/client/format";
import { TIP } from "@/lib/client/tips";
import { isSmallNote, isSourceNote, otherCoins, smallNote, walletStatus, walletSummary } from "./view";
import type { Load } from "@/lib/client/load";
import { Holdings, type PoolProps } from "./Holdings";

export type WalletMode = "wallet" | "watch";

interface Props extends PoolProps {
  /** Null until a wallet connects or an address is pasted. */
  address: string | null;
  mode: WalletMode | null;
  load: Load<Portfolio> | null;
  venues: Venue[];
  picker: ReactNode;
  onMove: (h: Holding, s: Suggestion, v: Venue) => void;
  /** Opens "Where to?" for a holding: the "Other places" button on each line. */
  onChoose?: (h: Holding) => void;
  onForget: () => void;
  onRetry: () => void;
  busy: boolean;
  sample?: boolean;
  /** Whether a move can be signed here. Defaults to a connected wallet; a pasted address only gets practice runs. */
  canSign?: boolean;
  /** One line from "Move here" when there is no wallet to move from yet. */
  hint?: string | null;
  /** Notes already shown under All rates. The wallet list leaves these out instead of repeating them; they stay there. */
  shared?: string[];
}

/** A plain sentence with every dollar amount in the money style. */
function Money({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\$[\d,]+)/).map((part, i) =>
        i % 2 ? (
          <span key={i} className="num money">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

export function WalletWindow(p: Props) {
  const title = p.sample ? "Your wallet (sample)" : "Your wallet";
  if (!p.address || !p.load) {
    return (
      <Window title={title} titleId="wallet-h" className="wallet-win">
        {p.hint ? (
          <p className="wallet-hint" role="status">
            {p.hint}
          </p>
        ) : null}
        {p.picker}
      </Window>
    );
  }
  const who = p.mode === "watch" ? "Watching" : "Connected to";
  const status = p.load.state === "ok" ? walletStatus(ago(p.load.data.at), p.sample, smallNote(p.load.data.warnings)) : null;
  return (
    <Window title={title} titleId="wallet-h" className="wallet-win" status={status} credit={p.load.state === "ok" && p.load.data.holdings.length > 0 ? <Credit /> : null}>
      {p.hint ? (
        <p className="wallet-hint" role="status">
          {p.hint}
        </p>
      ) : null}
      <div className="wallet-head">
        <p>
          {who} <span className="num">{shortAddress(p.address)}</span>
          {p.mode === "watch" ? (
            <span className="tag tag-watch">
              <Tip text={TIP.practice}>Practice run</Tip>
            </span>
          ) : null}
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
        <span>Reading this wallet.</span>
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
  const own = pf.warnings.filter((w) => !shared.has(w) && !isSmallNote(w) && !isSourceNote(w));
  const other = otherCoins(pf);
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
        <Money text={walletSummary(pf)} />
      </p>
      <Holdings
        portfolio={pf} venues={p.venues} pools={p.pools} onPool={p.onPool}
        onMove={p.onMove} onChoose={p.onChoose} busy={p.busy} canSign={p.canSign ?? p.mode === "wallet"}
      />
      {own.length > 0 ? (
        <Well role="status" className="state warn">
          <p>Notes on this wallet:</p>
          <ul className="dots">
            {own.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Well>
      ) : null}
      {other ? <p className="muted">{other}</p> : null}
    </>
  );
}
