// Links in a pool row's Details: only an https address is ever turned into a link.
/** An https address, or null. Nothing else is ever turned into a link. */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function hostOf(url: string | null | undefined): string | null {
  const s = safeUrl(url);
  return s ? new URL(s).hostname.replace(/^www\./, "") : null;
}
