// Links that open a page inside a phone wallet's own browser, where that wallet is available to the
// page. Every format below is copied from the wallet's own documentation, never written from memory.
// Each takes two values, both URL encoded: the page to open and the requesting app (its origin).

export type BrowseWallet = "Phantom" | "Solflare" | "Backpack";

export interface BrowseLink {
  name: BrowseWallet;
  href: string;
}

const FORMATS: ReadonlyArray<{ name: BrowseWallet; link: (url: string, ref: string) => string }> = [
  // https://phantom.com/ul/browse/<url>?ref=<ref>
  // Source: https://docs.phantom.com/phantom-deeplinks/other-methods/browse (read 2026-12-08).
  { name: "Phantom", link: (url, ref) => `https://phantom.com/ul/browse/${url}?ref=${ref}` },
  // https://solflare.com/ul/v1/browse/<url>?ref=<ref>
  // Source: https://docs.solflare.com/solflare/technical/deeplinks/other-methods/browse (read 2026-12-08).
  { name: "Solflare", link: (url, ref) => `https://solflare.com/ul/v1/browse/${url}?ref=${ref}` },
  // https://backpack.app/ul/v1/browse/<url>?ref=<ref>
  // Source: https://docs.backpack.app/deeplinks/other-methods/browse (read 2026-12-08).
  { name: "Backpack", link: (url, ref) => `https://backpack.app/ul/v1/browse/${url}?ref=${ref}` },
];

/**
 * One "browse" link per wallet for this page. The page URL and the ref (the page's origin, as in
 * Phantom's own example) are each URL encoded, as all three docs require.
 */
export function browseLinks(pageUrl: string): BrowseLink[] {
  const url = encodeURIComponent(pageUrl);
  const ref = encodeURIComponent(new URL(pageUrl).origin);
  return FORMATS.map((f) => ({ name: f.name, href: f.link(url, ref) }));
}

/**
 * True on an Android phone or tablet, an iPhone or an iPad. A recent iPad asks for desktop pages and
 * names itself a Mac, so a Mac that reports more than one touch point counts as an iPad.
 */
export function isPhone(userAgent: string, maxTouchPoints: number): boolean {
  if (/Android|iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}
