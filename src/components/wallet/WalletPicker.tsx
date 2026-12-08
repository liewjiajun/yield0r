"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Well } from "@/components/ui/Well";
import { WalletLogo } from "@/components/ui/Logo";
import { OpenInWallet, usePhonePage } from "@/components/wallet/OpenInWallet";
import "@/components/app/ux.css";

export interface WalletChoice {
  name: string;
  icon: string;
}

interface Props {
  wallets: WalletChoice[];
  connecting: string | null;
  onConnect: (name: string) => void;
  onPaste: (address: string) => void;
  error?: string | null;
}

/** The name Android Chrome's built in wallet link shows under, as seen on the page on 8 Dec 2026. */
const PHONE_LINK = "Mobile Wallet Adapter";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Wallets found in this browser, each with "Connect", and a box to paste any address to look at.
 * When the browser has no wallet the paste box leads, so a visitor reaches a wallet view in one step.
 * On a phone with no wallet, buttons open this page inside a wallet app, where the wallet is found.
 */
export function WalletPicker({ wallets, connecting, onConnect, onPaste, error }: Props) {
  const id = useId();
  const phonePage = usePhonePage();
  const [text, setText] = useState("");
  const [bad, setBad] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const a = text.trim();
    if (!BASE58.test(a)) {
      setBad("That is not a Solana address: it should be 32 to 44 letters and numbers.");
      return;
    }
    setBad(null);
    onPaste(a);
  }

  const none = wallets.length === 0;
  const connect = (
    <div className="picker-wallets">
      <h3 className="sub-h">Connect a wallet</h3>
      {none && phonePage ? (
        <OpenInWallet pageUrl={phonePage} />
      ) : none ? (
        <Well role="status" className="picker-none">
          No wallet found in this browser.
        </Well>
      ) : (
        <ul className="wallet-list">
          {wallets.map((w) => (
            <li key={w.name} className="wallet-row">
              <WalletLogo name={w.name} icon={w.icon} size={32} />
              <span className="wallet-name">{w.name}</span>
              <Button onClick={() => onConnect(w.name)} disabled={connecting !== null}>
                {connecting === w.name ? "Connecting..." : "Connect"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!none && phonePage && wallets.every((w) => w.name === PHONE_LINK) ? <OpenInWallet pageUrl={phonePage} /> : null}
      {error ? (
        <Well role="alert" className="state">
          {error}
        </Well>
      ) : null}
    </div>
  );
  const paste = (
    <form className="picker-paste" onSubmit={submit} noValidate>
      <h3 className="sub-h">
        <label htmlFor={`${id}-a`}>{none ? "Paste any address" : "Or paste any address"}</label>
      </h3>
      <input
        id={`${id}-a`}
        className="field sunken num"
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={bad ? `${id}-e` : undefined}
        aria-invalid={bad ? true : undefined}
        placeholder="Solana address"
      />
      {bad ? (
        <p className="field-err" id={`${id}-e`} role="alert">
          {bad}
        </p>
      ) : null}
      <Button type="submit">Look at this wallet</Button>
    </form>
  );

  // With no wallet to connect, the paste box is the only way in, so it comes first.
  return (
    <div className="picker">
      {none ? paste : connect}
      {none ? connect : paste}
    </div>
  );
}
