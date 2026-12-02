"use client";

import { useMemo, type ReactNode } from "react";
import { WalletProvider } from "@solana/wallet-adapter-react";
import type { Adapter } from "@solana/wallet-adapter-base";

/**
 * Wallets that follow the Wallet Standard (Phantom, Solflare, Backpack) are found on their own,
 * so the list of adapters is empty. There is no ConnectionProvider: the browser never talks to an RPC.
 */
export function Providers({ children }: { children: ReactNode }) {
  const wallets = useMemo<Adapter[]>(() => [], []);
  return (
    <WalletProvider wallets={wallets} autoConnect localStorageKey="yield0r-wallet" onError={() => undefined}>
      {children}
    </WalletProvider>
  );
}
