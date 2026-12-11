// Where coin and wallet logos come from. Coins match by exact mint, never by symbol, and only mints
// listed in token-logo-mints.json have a file on this site. Wallets match by exact name for the three
// whose marks are served here; any other wallet may show the icon its own extension hands over.
// Nothing is fetched from another server and nothing goes through a proxy.
import type { TokenInfo, Venue } from "@/lib/types";
import mintList from "./token-logo-mints.json";

const MINTS: ReadonlySet<string> = new Set<string>(mintList as string[]);

/** The local file for a coin, or null when this site has no logo for that exact mint. */
export function tokenLogoSrc(mint: string | null | undefined): string | null {
  return mint && MINTS.has(mint) ? `/logos/tokens/${mint}.png` : null;
}

const WALLET_FILES: Record<string, string> = {
  phantom: "/logos/wallets/phantom.png",
  solflare: "/logos/wallets/solflare.png",
  backpack: "/logos/wallets/backpack.png",
};

const PROTOCOL_FILES: Record<string, string> = {
  "kamino-lend": "/logos/protocols/kamino-lend.png",
  "jupiter-lend": "/logos/protocols/jupiter-lend.png",
};

/** The local file for a lender's own mark, by protocol id, or null when this site has none. */
export function protocolLogoSrc(protocol: string | null | undefined): string | null {
  return protocol ? (PROTOCOL_FILES[protocol] ?? null) : null;
}

/** Wallets named, with their logos, when the browser has none installed. Examples only, never links. */
export const EXAMPLE_WALLETS = ["Phantom", "Solflare", "Backpack"] as const;

/** The local file for a wallet whose mark is served here, matched on the whole name. */
export function walletLogoSrc(name: string): string | null {
  return WALLET_FILES[name.trim().toLowerCase()] ?? null;
}

const INLINE_IMAGE = /^data:image\/(png|svg\+xml|webp|gif|jpeg|avif)[;,]/i;

/**
 * The icon a wallet extension gives about itself. Wallet Standard icons are inline images, so only
 * those are used: an address on another server is ignored rather than loaded.
 */
export function adapterIconSrc(icon: string | null | undefined): string | null {
  const s = icon?.trim();
  return s && INLINE_IMAGE.test(s) ? s : null;
}

/**
 * The coin a rate row stands for. Liquid staking takes SOL in and leaves you holding the staking coin
 * (JitoSOL, mSOL), so that row shows the staking coin's mint, not SOL's. Lending rows show the coin
 * you deposit, because the receipt only tracks it.
 */
export function venueCoin(v: Venue): TokenInfo {
  return v.protocol === "lst" && v.receipt ? v.receipt : v.deposit;
}
