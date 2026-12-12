"use client";

import { useEffect, useState } from "react";
import { Header, Counter } from "@/components/page/Header";
import { Odometer } from "@/components/ui/Odometer";
import { PlaceLogo } from "@/components/ui/Logo";
import { MoveHere } from "@/components/rates/TopYields";
import { venueCoin } from "@/lib/client/places";
import { RatesWindow } from "@/components/rates/RatesWindow";
import { TopYields } from "@/components/rates/TopYields";
import { WalletWindow } from "@/components/wallet/WalletWindow";
import { WalletPicker } from "@/components/wallet/WalletPicker";
import { MoveDialog } from "@/components/move/MoveDialog";
import { WhereTo } from "@/components/move/WhereTo";
import { MoveWhat } from "@/components/move/MoveWhat";
import type { Destination } from "@/lib/client/move";
import { NO_WALLET_HINT } from "@/components/wallet/view";
import type { Holding } from "@/lib/types";
import { HowItWorks } from "@/components/page/HowItWorks";
import { StillBuilding } from "@/components/page/StillBuilding";
import { Footer } from "@/components/page/Footer";
import { MOCK_ATTRIBUTION, MOCK_WALLET } from "@/lib/client/mock";
import { LAB_STATES } from "./labStates";
import { bestRate, yearlyEarning } from "@/components/page/odometer";

/** Every state of the page, from typed sample data, behind a switcher. Nothing here is live. */
export function Lab() {
  const [id, setId] = useState(LAB_STATES[6].id);
  const [ready, setReady] = useState(false);
  // "Other places" on any sample holding opens its "Where to?" in place.
  const [chosen, setChosen] = useState<{ state: string; h: Holding } | null>(null);
  // "Move here" on any sample row opens "Move what?" in place, or the wallet line when there is no wallet.
  const [aimed, setAimed] = useState<{ state: string; to: Destination; holding?: Holding } | null>(null);
  // Times are shown in the visitor's clock, so the sample page draws only in the browser.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setReady(true), []);
  const s = LAB_STATES.find((x) => x.id === id) ?? LAB_STATES[0];
  const venues = s.yields.state === "ok" ? s.yields.data.venues : [];
  const odo = s.wallet?.state === "ok" ? yearlyEarning(s.wallet.data) : bestRate(s.yields);
  const noop = () => undefined;
  const whereTo = chosen && chosen.state === id ? chosen.h : s.whereTo;
  const pools = s.pools ?? [];
  const holdings = s.wallet?.state === "ok" ? s.wallet.data.holdings : null;
  const moveWhat = aimed && aimed.state === id && holdings ? aimed.to : s.moveWhat;
  const hint = s.hint ?? (aimed && aimed.state === id && !holdings ? NO_WALLET_HINT : null);
  const moveHere = (to: Destination) => setAimed({ state: id, to });
  if (!ready) return <p className="lab-wait">Loading the lab...</p>;

  return (
    <>
      <div className="lab-bar grey">
        <p className="lab-note">
          <strong>Lab.</strong> Every number on this page is a sample, not live data.
        </p>
        <label className="lab-pick">
          <span>State</span>
          <select className="field sunken" value={id} onChange={(e) => setId(e.target.value)}>
            {LAB_STATES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="page">
        <Header
          odometer={
            <Counter label={`${odo.label} (sample)`} note={odo.note} tip={odo.tip} logo={odo.top ? <PlaceLogo protocol={odo.top.protocol} token={venueCoin(odo.top)} size={32} /> : undefined} action={odo.top ? <MoveHere to={{ kind: "venue", venue: odo.top }} onMoveHere={moveHere} /> : undefined}>
              <Odometer value={odo.value} cells={odo.cells} tone={odo.tone} label={odo.label} />
            </Counter>
          }
        />
        <main id="main" className="main">
          <TopYields load={s.yields} onMoveHere={moveHere} />
          <RatesWindow load={s.yields} pools={s.pools ? { state: "ok", data: { at: "2026-12-03T03:00:00Z", pools, warnings: [] } } : undefined} sample onMoveHere={moveHere} />
          <HowItWorks />
          <WalletWindow
            address={s.wallet ? MOCK_WALLET : null}
            mode="wallet"
            load={s.wallet}
            venues={venues}
            pools={pools}
            onPool={(holding, pool) => setAimed({ state: id, to: { kind: "pool", pool }, holding })}
            picker={
              <WalletPicker
                wallets={id === "nowallet" ? [] : [{ name: "Phantom", icon: "" }, { name: "Solflare", icon: "" }, { name: "Backpack", icon: "" }]}
                connecting={null}
                onConnect={noop}
                onPaste={noop}
              />
            }
            onMove={noop}
            onChoose={(h) => setChosen({ state: id, h })}
            onForget={noop}
            onRetry={noop}
            busy={false}
            hint={hint}
            sample
          />
          {s.move ? (
            <MoveDialog
              key={id}
              ctx={s.move.ctx}
              phase={s.move.phase}
              onApprove={noop}
              onClose={noop}
              onBack={s.move.ctx.suggestion ? undefined : noop}
              onAmount={noop}
              amountDraft={s.amountDraft}
              inline
              sample
            />
          ) : null}
          {!s.move && moveWhat ? (
            <MoveWhat to={moveWhat} holdings={aimed?.state === id && aimed.holding ? [aimed.holding] : holdings ?? []} onPick={noop} onClose={() => setAimed(null)} inline sample />
          ) : null}
          {!s.move && !moveWhat && whereTo ? (
            <WhereTo holding={whereTo} venues={venues} pools={pools} onPick={noop} onClose={() => setChosen(null)} inline sample />
          ) : null}
          <StillBuilding />
        </main>
        <Footer credits={MOCK_ATTRIBUTION} />
      </div>
    </>
  );
}
