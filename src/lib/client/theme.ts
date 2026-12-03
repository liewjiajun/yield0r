// The colour switch. A data-theme attribute on <html> picks the dark 1997 page ("dark", the default)
// or the light Windows 95 desktop ("light"). An inline script in the layout sets it before the first
// paint: the saved choice first, otherwise what the system asks for.
export const THEME_KEY = "yield0r-theme";

export type Theme = "dark" | "light";

const SYSTEM_LIGHT = "(prefers-color-scheme: light)";

function isTheme(x: unknown): x is Theme {
  return x === "dark" || x === "light";
}

/** The choice saved on this device, or null when the visitor has not picked one. */
function savedTheme(): Theme | null {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return isTheme(t) ? t : null;
  } catch {
    return null;
  }
}

function systemTheme(): Theme {
  if (typeof window === "undefined" || !window.matchMedia) return "dark";
  return window.matchMedia(SYSTEM_LIGHT).matches ? "light" : "dark";
}

/** The theme on the page now. Null on the server, where there is no page yet. */
export function currentTheme(): Theme | null {
  if (typeof document === "undefined") return null;
  const t = document.documentElement.getAttribute("data-theme");
  return isTheme(t) ? t : "dark";
}

/** The phone browser bar takes the colour of the page ground, read from the CSS so no colour lives here. */
function syncBar(): void {
  const meta = document.querySelector('meta[name="theme-color"]');
  const ground = getComputedStyle(document.documentElement).backgroundColor;
  if (meta && ground) meta.setAttribute("content", ground);
}

function paint(t: Theme): void {
  document.documentElement.setAttribute("data-theme", t);
  syncBar();
}

/** The visitor picked a theme: show it and remember it on this device. */
export function setTheme(t: Theme): void {
  paint(t);
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    // Private windows can refuse storage. The switch still works for this visit.
  }
}

/**
 * For useSyncExternalStore. Calls back when the theme changes: from the switch, from another tab,
 * or from the system while the visitor has not picked one.
 */
export function subscribeTheme(onChange: () => void): () => void {
  const root = document.documentElement;
  const watch = new MutationObserver(onChange);
  watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  const system = window.matchMedia ? window.matchMedia(SYSTEM_LIGHT) : null;
  const onSystem = () => {
    if (!savedTheme()) paint(systemTheme());
  };
  system?.addEventListener("change", onSystem);

  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY) paint(isTheme(e.newValue) ? e.newValue : systemTheme());
  };
  window.addEventListener("storage", onStorage);

  syncBar();
  return () => {
    watch.disconnect();
    system?.removeEventListener("change", onSystem);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Runs in <head> before the first paint, so a visitor never sees the wrong theme flash. Storage is
 * read in its own try: a browser that refuses storage still gets the system theme.
 */
export const themeScript = `(function(){var r=document.documentElement,t=null;try{t=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}if(t!=="light"&&t!=="dark")t=window.matchMedia&&window.matchMedia(${JSON.stringify(SYSTEM_LIGHT)}).matches?"light":"dark";r.setAttribute("data-theme",t)})();`;
