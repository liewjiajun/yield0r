"use client";

import { useEffect, useState } from "react";
import { isStill, prefersReducedMotion, setStill } from "@/lib/client/still";

/** WCAG 2.2.2: a visible switch that freezes every animation and remembers the choice. */
export function StopAnimations() {
  const [still, setLocal] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    // Read the choice the inline script already applied before the first paint.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocal(isStill());
    setReduced(prefersReducedMotion());
  }, []);

  if (reduced) {
    return <p className="still-note">Animations are off because your system asks for less motion.</p>;
  }

  return (
    <button
      type="button"
      className="btn raised btn-small"
      aria-pressed={still}
      onClick={() => {
        setStill(!still);
        setLocal(!still);
      }}
    >
      <span className="btn-label">{still ? "Start animations" : "Stop animations"}</span>
    </button>
  );
}
