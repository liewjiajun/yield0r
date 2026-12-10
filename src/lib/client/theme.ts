// The colour switch. A data-theme attribute on <html> picks the light Windows 95 desktop ("light", the
// default) or the dark 1997 page ("dark"). The server renders "light"; an inline script in the layout
// applies a saved choice before the first paint. What the system asks for is not read.
export const THEME_KEY = "yield0r-theme";

export type Theme = "dark" | "light";

/** Every visitor with no saved choice gets this, whatever their system asks for. */
export const DEFAULT_THEME: Theme = "light";

function isTheme(x: unknown): x is Theme {
  return x === "dark" || x === "light";
}

/** The theme on the page now. Null on the server, where there is no page yet. */
export function currentTheme(): Theme | null {
  if (typeof document === "undefined") return null;
  const t = document.documentElement.getAttribute("data-theme");
  return isTheme(t) ? t : DEFAULT_THEME;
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
 * For useSyncExternalStore. Calls back when the theme changes: from the switch or from another tab.
 */
export function subscribeTheme(onChange: () => void): () => void {
  const root = document.documentElement;
  const watch = new MutationObserver(onChange);
  watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY) paint(isTheme(e.newValue) ? e.newValue : DEFAULT_THEME);
  };
  window.addEventListener("storage", onStorage);

  syncBar();
  return () => {
    watch.disconnect();
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Runs in <head> before the first paint, after the stylesheets: a saved "dark" or "light" wins, anything
 * else gets the default. Storage is read in its own try, so a browser that refuses it still gets the
 * default. It then adds the theme colour meta from the page ground in the CSS, so the browser bar, the
 * page and the server HTML agree from the first frame.
 */
export const themeScript = `(function(){var r=document.documentElement,t=null;try{t=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}if(t!=="light"&&t!=="dark")t=${JSON.stringify(DEFAULT_THEME)};r.setAttribute("data-theme",t);try{var m=document.createElement("meta");m.name="theme-color";m.content=getComputedStyle(r).backgroundColor;document.head.appendChild(m)}catch(e){}})();`;
