"use client";

import { useCallback, useState, type ReactNode } from "react";
import type { TokenInfo } from "@/lib/types";
import { adapterIconSrc, protocolLogoSrc, tokenLogoSrc, walletLogoSrc } from "@/lib/client/logos";
import "./logo.css";

export type LogoSize = 16 | 20 | 24 | 32 | 48;

interface Props {
  /** Files to try in order. Empty entries are skipped; each one that fails to load is dropped. */
  srcs: ReadonlyArray<string | null | undefined>;
  /** The symbol or wallet name. Its first letter is the fallback. */
  text: string;
  size?: LogoSize;
  /** Accessible name. Empty by default: every logo sits next to the name it shows. */
  label?: string;
  /** Shown when no file works. Defaults to the first letter in a bevel box. */
  fallback?: ReactNode;
}

/**
 * A small logo at a fixed size, so nothing moves while the file loads. When there is no file, or
 * every file fails, the fallback takes the same box.
 */
export function Logo({ srcs, text, size = 24, label = "", fallback }: Props) {
  const [bad, setBad] = useState<readonly string[]>([]);
  const src = srcs.find((s): s is string => !!s && !bad.includes(s)) ?? null;
  const fail = useCallback((s: string) => setBad((b) => (b.includes(s) ? b : [...b, s])), []);
  // A file that failed before the page became interactive never fires onError, so look once on mount.
  // Inline images are left out: an SVG without a set size can report a width of 0 and still be fine.
  const check = useCallback(
    (el: HTMLImageElement | null) => {
      if (el && src && !src.startsWith("data:") && el.complete && el.naturalWidth === 0) fail(src);
    },
    [src, fail],
  );

  if (!src) {
    if (fallback !== undefined) return <>{fallback}</>;
    // The letter is drawn by CSS from data-letter, so it never joins the text of a link or a copied line.
    return (
      <span
        className={`logo logo-${size} logo-letter`}
        data-letter={text.trim().slice(0, 1).toUpperCase() || "?"}
        role={label ? "img" : undefined}
        aria-label={label || undefined}
        aria-hidden={label ? undefined : true}
      />
    );
  }
  return (
    // Plain img on purpose: fixed tiny local files and inline wallet icons gain nothing from the optimiser.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      ref={check}
      src={src}
      alt={label}
      width={size}
      height={size}
      className={`logo logo-${size}`}
      decoding="async"
      draggable={false}
      onError={() => fail(src)}
    />
  );
}

interface CoinProps {
  /** The exact mint. Logos are matched on this, never on the symbol. */
  mint: string;
  symbol: string;
  size?: LogoSize;
  label?: string;
  fallback?: ReactNode;
}

/** A coin's logo from this site, for mints that have one. Any other coin gets the fallback. */
export function CoinLogo({ mint, symbol, size, label, fallback }: CoinProps) {
  return <Logo srcs={[tokenLogoSrc(mint)]} text={symbol} size={size} label={label} fallback={fallback} />;
}

/** The same, from a coin's details. Pass the coin the row is about: for liquid staking, the staking coin. */
export function TokenLogo({ token, ...rest }: Omit<CoinProps, "mint" | "symbol"> & { token: TokenInfo }) {
  return <CoinLogo mint={token.mint} symbol={token.symbol} {...rest} />;
}

/**
 * The mark of the place a rate comes from: the lender's own mark for Jupiter Lend and Kamino Lend, the
 * staking coin itself for liquid staking, else the coin.
 */
export function PlaceLogo({ protocol, token, size, label }: { protocol: string; token: TokenInfo; size?: LogoSize; label?: string }) {
  return <Logo srcs={[protocolLogoSrc(protocol), tokenLogoSrc(token.mint)]} text={token.symbol} size={size} label={label} />;
}

interface WalletProps {
  name: string;
  /** The icon the wallet extension reports about itself, used when this site has no file for it. */
  icon?: string | null;
  size?: LogoSize;
  label?: string;
}

/** A wallet's logo: this site's file for Phantom, Solflare and Backpack, else the extension's own icon. */
export function WalletLogo({ name, icon, size, label }: WalletProps) {
  return <Logo srcs={[walletLogoSrc(name), adapterIconSrc(icon)]} text={name} size={size} label={label} />;
}

/**
 * A logo inside running text, kept on one line with the first word of the name it belongs to, so a
 * narrow screen never leaves the logo alone at the end of a line. The text itself is unchanged.
 */
export function LogoName({ logo, text }: { logo: ReactNode; text: string }) {
  const i = text.indexOf(" ");
  const first = i < 0 ? text : text.slice(0, i);
  const rest = i < 0 ? "" : text.slice(i);
  return (
    <>
      <span className="logo-name">
        {logo}
        {first}
      </span>
      {rest}
    </>
  );
}
