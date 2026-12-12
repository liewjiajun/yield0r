"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import { Header, Counter } from "@/components/page/Header";
import { Odometer } from "@/components/ui/Odometer";
import { PlaceLogo } from "@/components/ui/Logo";
import { MoveHere } from "@/components/rates/TopYields";
import { venueCoin } from "@/lib/client/places";
import { RatesWindow } from "@/components/rates/RatesWindow";
import { TopYields } from "@/components/rates/TopYields";
import { usePools } from "@/components/pools/usePools";
import { WalletWindow } from "@/components/wallet/WalletWindow";
import { WalletPicker } from "@/components/wallet/WalletPicker";
import { MoveDialog } from "@/components/move/MoveDialog";
import { WhereTo } from "@/components/move/WhereTo";
import { MoveWhat } from "@/components/move/MoveWhat";
import { HowItWorks } from "@/components/page/HowItWorks";
import { StillBuilding } from "@/components/page/StillBuilding";
import { Footer } from "@/components/page/Footer";
import { bestRate, yearlyEarning } from "@/components/page/odometer";
import { usePortfolio, useYields } from "@/lib/client/useYields";
import { useMove } from "@/lib/client/useMove";
import type { Destination } from "@/lib/client/move";
import { focusWallet, NO_WALLET_HINT } from "@/components/wallet/view";
import { phaseText } from "@/components/move/MoveBody";

/** The real page. Everything here is live; nothing is sample data. */
const noStore = () => () => undefined;

export function App() {
  const { load: yields, retry } = useYields();
  // Pools can take about 30 seconds cold. The rates show first; pool rows join All rates when they land.
  const { load: pools } = usePools();
  const w = useWallet();
  const [watched, setWatched] = useState<string | null>(null);
  const [connectErr, setConnectErr] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  /** The one line "Move here" leaves in the wallet box when there is no wallet to move from. */
  const [hint, setHint] = useState<string | null>(null);

  const connected = w.connected && w.publicKey ? w.publicKey.toBase58() : null;
  const address = connected ?? watched;
  const mode = connected ? "wallet" : watched ? "watch" : null;
  const { load: portfolio, reload } = usePortfolio(address);
  const venues = yields.state === "ok" ? yields.data.venues : [];
  const poolRows = pools.state === "ok" ? pools.data.pools : [];
  const move = useMove(address, !connected, venues, connected ? w.signAllTransactions : undefined, reload);

  // The server knows no wallets, and Android Chrome has one from the very first client render. The
  // list is read only after the page has loaded, so the first client render matches the server's.
  const loaded = useSyncExternalStore(noStore, () => true, () => false);
  const found = loaded
    ? w.wallets
        .filter((x) => x.readyState === WalletReadyState.Installed || x.readyState === WalletReadyState.Loadable)
        .map((x) => ({ name: x.adapter.name, icon: x.adapter.icon }))
    : [];

  const connect = useCallback(
    async (name: string) => {
      setConnectErr(null);
      setConnecting(name);
      try {
        const target = w.wallets.find((x) => x.adapter.name === name);
        if (!target) throw new Error("That wallet is no longer available.");
        w.select(name as WalletName);
        await target.adapter.connect();
        setWatched(null);
      } catch (e) {
        const msg = (e as Error).message || "";
        setConnectErr(`${name} did not connect. ${msg ? `It said: ${msg}` : "You can try again or paste an address instead."}`);
        w.select(null);
      } finally {
        setConnecting(null);
      }
    },
    [w],
  );

  const forget = useCallback(() => {
    if (connected) w.disconnect().catch(() => undefined);
    setWatched(null);
    setHint(null);
  }, [connected, w]);

  const holdings = portfolio?.state === "ok" ? portfolio.data.holdings : null;
  const moveHere = useCallback(
    (to: Destination) => {
      if (holdings) {
        setHint(null);
        move.aim(to, holdings);
        return;
      }
      setHint(portfolio?.state === "loading" ? "This wallet is still being read. Then pick where to maxx." : NO_WALLET_HINT);
      focusWallet();
    },
    [holdings, portfolio?.state, move],
  );

  const odo = portfolio?.state === "ok" ? yearlyEarning(portfolio.data) : bestRate(yields);
  const credits = yields.state === "ok" ? yields.data.attribution : [];

  return (
    <div className="page">
      <Header
        odometer={
          <Counter label={odo.label} note={odo.note} tip={odo.tip} logo={odo.top ? <PlaceLogo protocol={odo.top.protocol} token={venueCoin(odo.top)} size={32} /> : undefined} action={odo.top ? <MoveHere to={{ kind: "venue", venue: odo.top }} onMoveHere={moveHere} /> : undefined}>
            <Odometer value={odo.value} cells={odo.cells} tone={odo.tone} label={odo.label} />
          </Counter>
        }
      />
      <main id="main" className="main">
        <HowItWorks />
        <WalletWindow
          address={address}
          mode={mode}
          load={portfolio}
          venues={venues}
          pools={poolRows}
          onPool={(h, pool) => move.aim({ kind: "pool", pool }, [h])}
          picker={<WalletPicker wallets={found} connecting={connecting} onConnect={connect} onPaste={setWatched} error={connectErr} />}
          onMove={move.open}
          onChoose={move.choose}
          onForget={forget}
          onRetry={reload}
          busy={move.ctx !== null || move.picking !== null || move.target !== null}
          hint={holdings ? null : hint}
          canSign={connected !== null && w.signAllTransactions !== undefined}
          shared={yields.state === "ok" ? yields.data.warnings : []}
        />
        <TopYields load={yields} onRetry={retry} onMoveHere={moveHere} />
        <RatesWindow load={yields} pools={pools} onRetry={retry} onMoveHere={moveHere} />
        <StillBuilding />
      </main>
      <Footer credits={credits} />
      <p className="sr" aria-live="polite" role="status">
        {move.ctx ? phaseText(move.phase, move.ctx) : ""}
      </p>
      {move.ctx ? (
        <MoveDialog
          ctx={move.ctx}
          phase={move.phase}
          onApprove={move.approve}
          onClose={move.close}
          onBack={move.canBack ? move.back : undefined}
          onAmount={move.setAmount}
          pasted={!connected}
        />
      ) : move.target ? (
        <MoveWhat to={move.target.to} holdings={holdings ?? []} error={move.pickError} onPick={move.pickHolding} onClose={move.close} />
      ) : move.picking ? (
        <WhereTo
          holding={move.picking}
          venues={venues}
          pools={poolRows}
          poolsNote={pools.state === "loading" ? "Pools are still loading. They join this list when they arrive." : pools.state === "error" ? "The pool list could not be read, so no pools are listed." : null}
          error={move.pickError}
          onPick={(p) => move.pick(p.to)}
          onClose={move.close}
        />
      ) : null}
    </div>
  );
}
