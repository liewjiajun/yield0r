"use client";

import { useSyncExternalStore } from "react";
import { currentTheme, setTheme, subscribeTheme, type Theme } from "@/lib/client/theme";

const CHOICES: { theme: Theme; label: string }[] = [
  { theme: "dark", label: "Dark" },
  { theme: "light", label: "Light" },
];

/**
 * Two toolbar buttons: the dark 1997 page or the light Windows 95 desktop. The pressed one is drawn
 * sunken from the first paint by CSS that reads <html data-theme>; aria-pressed follows once the page
 * is interactive. The choice is kept on this device.
 */
export function ThemeSwitch() {
  // The server has no theme (null), so the first render matches the server HTML and never trips hydration.
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => null);
  return (
    <div className="theme-switch" role="group" aria-label="Colours">
      {CHOICES.map((c) => (
        <button
          key={c.theme}
          type="button"
          className={`btn raised btn-small theme-${c.theme}`}
          aria-pressed={theme === null ? undefined : theme === c.theme}
          onClick={() => setTheme(c.theme)}
        >
          <span className="btn-label">{c.label}</span>
        </button>
      ))}
    </div>
  );
}
