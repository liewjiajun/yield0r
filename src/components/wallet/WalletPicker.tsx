"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Well } from "@/components/ui/Well";
import { LogoName, WalletLogo } from "@/components/ui/Logo";
import { EXAMPLE_WALLETS } from "@/lib/client/logos";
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

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * "Phantom, Solflare and Backpack", each name with its logo. Plain words, not links: nothing here
 * connects, it only shows what to look for once a wallet is installed.
 */
function Examples() {
  const last = EXAMPLE_WALLETS.length - 1;
  return (
    <>
      {EXAMPLE_WALLETS.map((name, i) => (
        <span key={name}>
          {i === 0 ? "" : i === last ? " and " : ", "}
          <LogoName logo={<WalletLogo name={name} size={20} />} text={name} />
        </span>
      ))}
    </>
  );
}

/**
 * Wallets found in this browser, each with "Connect", and a box to paste any address to look at.
 * When the browser has no wallet the paste box leads, so a visitor reaches a wallet view in one step.
 */
export function WalletPicker({ wallets, connecting, onConnect, onPaste, error }: Props) {
  const id = useId();
  const [text, setText] = useState("");
  const [bad, setBad] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const a = text.trim();
    if (!BASE58.test(a)) {
      setBad("That does not look like a Solana address. It should be 32 to 44 letters and numbers.");
      return;
    }
    setBad(null);
    onPaste(a);
  }

  const none = wallets.length === 0;
  const connect = (
    <div className="picker-wallets">
      <h3 className="sub-h">Connect a wallet</h3>
      {none ? (
        <Well role="status" className="picker-none">
          No Solana wallet was found in this browser. <Examples /> appear here once installed.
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
      <p className="muted" id={`${id}-h`}>
        Watch only. Every plan for it is a practice run, because only the owner&apos;s wallet can sign.
      </p>
      <input
        id={`${id}-a`}
        className="field sunken num"
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={bad ? `${id}-h ${id}-e` : `${id}-h`}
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
