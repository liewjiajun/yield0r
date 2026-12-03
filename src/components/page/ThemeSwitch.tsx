"use client";

import { useSyncExternalStore } from "react";
import { currentTheme, setTheme, subscribeTheme } from "@/lib/client/theme";

// Hand-drawn 16 x 16 glyphs, one art pixel to 2 CSS px. k is the navy outline, y the sun fill.
const SUN = [
  "................",
  ".......kk.......",
  "...k...kk...k...",
  "....k......k....",
  "......kkkk......",
  ".....kyyyyk.....",
  "....kyyyyyyk....",
  ".kk.kyyyyyyk.kk.",
  ".kk.kyyyyyyk.kk.",
  "....kyyyyyyk....",
  ".....kyyyyk.....",
  "......kkkk......",
  "....k......k....",
  "...k...kk...k...",
  ".......kk.......",
  "................",
];

const MOON = [
  "................",
  ".....kk.........",
  "....kk..........",
  "...kyk..........",
  "..kyyk..........",
  ".kyyyk..........",
  ".kyyyk..........",
  ".kyyyyk.........",
  ".kyyyyyk........",
  ".kyyyyyyk.....k.",
  ".kyyyyyyykkkkkk.",
  "..kyyyyyyyyyyk..",
  "...kyyyyyyyyk...",
  "....kyyyyyyk....",
  ".....kkkkkk.....",
  "................",
];

/** One SVG path per colour: every horizontal run of that letter becomes a 1 unit tall rectangle. */
function runs(rows: readonly string[], ch: string): string {
  let d = "";
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (row[x] !== ch) {
        x++;
        continue;
      }
      let end = x;
      while (end < row.length && row[end] === ch) end++;
      d += `M${x} ${y}h${end - x}v1h${x - end}z`;
      x = end;
    }
  });
  return d;
}

const GLYPHS = {
  sun: { fill: runs(SUN, "y"), ink: runs(SUN, "k") },
  moon: { fill: runs(MOON, "y"), ink: runs(MOON, "k") },
};

function Glyph({ name }: { name: keyof typeof GLYPHS }) {
  const g = GLYPHS[name];
  return (
    <svg
      className="theme-glyph"
      viewBox="0 0 16 16"
      width="32"
      height="32"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <path className="theme-glyph-fill" d={g.fill} />
      <path className="theme-glyph-ink" d={g.ink} />
    </svg>
  );
}

const TO_LIGHT = "Switch to light theme";
const TO_DARK = "Switch to dark theme";

/**
 * One icon button in the upper right of the header. The dark page shows a sun (switch to light); the
 * light page shows a crescent moon (switch to dark). Both glyphs and both names are in the HTML and CSS
 * that reads <html data-theme> shows one, so the icon and the accessible name are right from the first
 * paint, before any script runs. The choice is kept on this device.
 */
export function ThemeSwitch() {
  // The server has no theme (null), so the first render matches the server HTML and never trips hydration.
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => null);
  const title = theme === null ? "Switch between the dark and light themes" : theme === "light" ? TO_DARK : TO_LIGHT;
  return (
    <button
      type="button"
      className="btn raised theme-toggle"
      title={title}
      onClick={() => setTheme(currentTheme() === "light" ? "dark" : "light")}
    >
      <span className="btn-label">
        <span className="theme-to-light">
          <Glyph name="sun" />
          <span className="sr">{TO_LIGHT}</span>
        </span>
        <span className="theme-to-dark">
          <Glyph name="moon" />
          <span className="sr">{TO_DARK}</span>
        </span>
      </span>
    </button>
  );
}
