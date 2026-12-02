// The "Stop animations" switch. A data-still attribute on <html> freezes every animation in CSS.
export const STILL_KEY = "yield0r-still";

export function isStill(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.hasAttribute("data-still");
}

export function setStill(still: boolean): void {
  const root = document.documentElement;
  if (still) root.setAttribute("data-still", "");
  else root.removeAttribute("data-still");
  try {
    localStorage.setItem(STILL_KEY, still ? "1" : "0");
  } catch {
    // Private windows can refuse storage. The switch still works for this visit.
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
