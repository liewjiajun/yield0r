"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

interface Props {
  /** Accessible name of the whole strip. */
  label: string;
  children: ReactNode;
}

const STEP = 4; // px per jump
const FRAME = 125; // ms per jump

/**
 * The one marquee. It jumps 4px every 125 ms, pauses on hover and focus, and becomes a still line
 * that can be scrolled when animations are stopped. The track is copied once so it loops
 * without a gap; the copy is hidden from screen readers and the keyboard.
 */
export function Marquee({ label, children }: Props) {
  const copy = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = copy.current;
    if (!el) return;
    const measure = () => {
      el.style.minWidth = "";
      const w = Math.ceil(el.getBoundingClientRect().width / STEP) * STEP;
      el.style.minWidth = `${w}px`;
      setWidth(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el.firstElementChild ?? el);
    document.fonts?.ready.then(measure).catch(() => undefined);
    return () => ro.disconnect();
  }, [children]);

  const n = Math.max(1, width / STEP);
  const style = {
    "--n": n,
    "--dur": `${n * FRAME}ms`,
    "--shift": `-${width}px`,
  } as CSSProperties;

  return (
    <section className="marquee sunken" aria-label={label} tabIndex={0}>
      <div className={width ? "marquee-track run" : "marquee-track"} style={style}>
        <div className="marquee-copy" ref={copy}>
          <div className="marquee-inner">{children}</div>
        </div>
        <div className="marquee-copy" aria-hidden="true" inert>
          <div className="marquee-inner">{children}</div>
        </div>
      </div>
    </section>
  );
}
