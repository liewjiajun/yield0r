"use client";

import { useSyncExternalStore } from "react";
import { WalletLogo } from "@/components/ui/Logo";
import { browseLinks, isPhone } from "@/lib/client/deeplink";
import "./open-in.css";

const still = () => () => {};
const onPhone = () =>
  isPhone(navigator.userAgent, navigator.maxTouchPoints ?? 0) ? `${window.location.origin}/` : null;
const onServer = () => null;

/**
 * This page's address when it is open on a phone, else null. Always null on the server and in the
 * first client render, so both match; the real value arrives straight after.
 */
export function usePhonePage(): string | null {
  return useSyncExternalStore(still, onPhone, onServer);
}

/**
 * On a phone with no wallet in the browser: one button per wallet that opens this page inside that
 * wallet's own browser, where the wallet is available. Each is a plain link in the raised button style.
 */
export function OpenInWallet({ pageUrl }: { pageUrl: string }) {
  return (
    <div className="open-in" role="group" aria-label="Open yield0r in a wallet app">
      <p className="open-in-line">On a phone, open yield0r inside your wallet app:</p>
      <ul className="open-in-list">
        {browseLinks(pageUrl).map((l) => (
          <li key={l.name}>
            <a className="btn raised open-in-btn" href={l.href} rel="noopener noreferrer">
              <span className="btn-label">
                <WalletLogo name={l.name} size={24} />
                Open in {l.name}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
