"use client";

import { useEffect, useState } from "react";
import { Header, Counter } from "@/components/page/Header";
import { Odometer } from "@/components/ui/Odometer";
import { RatesWindow } from "@/components/rates/RatesWindow";
import { TopYields } from "@/components/rates/TopYields";
import { WalletWindow } from "@/components/wallet/WalletWindow";
import { WalletPicker } from "@/components/wallet/WalletPicker";
import { MoveDialog } from "@/components/move/MoveDialog";
import { StopAnimations } from "@/components/page/StopAnimations";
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
  // Times are shown in the visitor's clock, so the sample page draws only in the browser.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setReady(true), []);
  const s = LAB_STATES.find((x) => x.id === id) ?? LAB_STATES[0];
  const venues = s.yields.state === "ok" ? s.yields.data.venues : [];
  const odo = s.wallet?.state === "ok" ? yearlyEarning(s.wallet.data) : bestRate(s.yields);
  const noop = () => undefined;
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
            <Counter label={`${odo.label} (sample)`} note={odo.note}>
              <Odometer value={odo.value} cells={odo.cells} tone={odo.tone} label={odo.label} />
            </Counter>
          }
          tools={<StopAnimations />}
        />
        <main id="main" className="main">
          <TopYields load={s.yields} />
          <WalletWindow
            address={s.wallet ? MOCK_WALLET : null}
            mode="wallet"
            load={s.wallet}
            venues={venues}
            picker={
              <WalletPicker
                wallets={id === "nowallet" ? [] : [{ name: "Phantom", icon: "" }, { name: "Solflare", icon: "" }, { name: "Backpack", icon: "" }]}
                connecting={null}
                onConnect={noop}
                onPaste={noop}
              />
            }
            onMove={noop}
            onForget={noop}
            onRetry={noop}
            busy={false}
            sample
          />
          {s.move ? <MoveDialog ctx={s.move.ctx} phase={s.move.phase} onApprove={noop} onClose={noop} inline sample /> : null}
          <RatesWindow load={s.yields} sample />
          <HowItWorks />
          <StillBuilding />
        </main>
        <Footer credits={MOCK_ATTRIBUTION} />
      </div>
    </>
  );
}
