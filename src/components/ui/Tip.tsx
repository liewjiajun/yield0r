"use client";

import { useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import "./tip.css";

// One tooltip open at a time, across the whole page.
let current: string | null = null;
const subs = new Set<() => void>();
const setCurrent = (id: string | null) => {
  if (current === id) return;
  current = id;
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const read = () => current;
const none = () => null;

/** Under this width the box sits in the flow under its trigger instead of floating. */
const NARROW = "(max-width: 720px)";
const EDGE = 8;

function useTip(id: string) {
  const open = useSyncExternalStore(subscribe, read, none) === id;
  const wrap = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const since = useRef(0);
  const byHover = useRef(false);

  const show = (hover: boolean) => {
    if (current !== id) since.current = Date.now();
    byHover.current = hover;
    setCurrent(id);
  };
  const hide = () => {
    if (current === id) setCurrent(null);
  };

  // A tap outside or Escape closes it.
  useEffect(() => {
    if (!open) return;
    // A tap on another tooltip word switches to it through that word's own focus, so the page does not
    // shift under the finger before the tap lands.
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (wrap.current && !wrap.current.contains(t) && !t.closest?.(".tip-word, .tip-mark")) hide();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  });

  // Floating: keep the box inside the window it sits in, and inside the screen.
  useLayoutEffect(() => {
    const b = box.current;
    if (!open || !b) return;
    b.style.left = "";
    if (window.matchMedia(NARROW).matches) return;
    const r = b.getBoundingClientRect();
    const host = b.closest(".win, .dialog, .top, .foot")?.getBoundingClientRect();
    const lo = Math.max(EDGE, (host?.left ?? 0) + EDGE);
    const hi = Math.min(document.documentElement.clientWidth - EDGE, (host?.right ?? Infinity) - EDGE);
    let shift = 0;
    if (r.right > hi) shift = hi - r.right;
    if (r.left + shift < lo) shift = lo - r.left;
    if (shift !== 0) b.style.left = `${Math.round(shift)}px`;
  }, [open]);

  const trigger = {
    "aria-expanded": open,
    onClick: () => {
      // A tap focuses and clicks at once: the focus opens it, so that click must not close it again.
      // A click on a tooltip opened by hover keeps it open.
      if (!open) show(false);
      else if (byHover.current || Date.now() - since.current <= 400) byHover.current = false;
      else hide();
    },
    onFocus: () => show(false),
    onBlur: () => hide(),
    // Hover opens it only where it floats. In the flow it would push the rows under the pointer and flicker.
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && !window.matchMedia(NARROW).matches) show(true);
    },
  };
  const onLeave = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && byHover.current) hide();
  };
  return { open, wrap, box, trigger, onLeave };
}

interface Props {
  text: string;
  children?: ReactNode;
  className?: string;
}

function Box({ id, text, open, box }: { id: string; text: string; open: boolean; box: React.RefObject<HTMLSpanElement | null> }) {
  return (
    <span id={id} ref={box} role="tooltip" className="tip-box" hidden={!open}>
      {text}
    </span>
  );
}

/** A word that explains itself: a text button with a dotted underline and a yellow Windows 95 tooltip. */
export function Tip({ text, children, className }: Props) {
  const id = useId();
  const { open, wrap, box, trigger, onLeave } = useTip(id);
  return (
    <span ref={wrap} className={`tip ${className ?? ""}`} data-open={open || undefined} onPointerLeave={onLeave}>
      <button type="button" className="tip-word" aria-describedby={`${id}-t`} {...trigger}>
        {children}
      </button>
      <Box id={`${id}-t`} text={text} open={open} box={box} />
    </span>
  );
}

/** A small square "?" for places with no word to wrap. */
export function TipMark({ text, label = "What is this?" }: { text: string; label?: string }) {
  const id = useId();
  const { open, wrap, box, trigger, onLeave } = useTip(id);
  return (
    <span ref={wrap} className="tip" data-open={open || undefined} onPointerLeave={onLeave}>
      <button type="button" className="tip-mark raised" aria-label={label} aria-describedby={`${id}-t`} {...trigger}>
        <span aria-hidden="true">?</span>
      </button>
      <Box id={`${id}-t`} text={text} open={open} box={box} />
    </span>
  );
}
