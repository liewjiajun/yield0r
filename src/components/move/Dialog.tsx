"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Window } from "@/components/ui/Window";

interface Props {
  title: string;
  children: ReactNode;
  /** Escape and the close box call this. Leave it out while something must not be interrupted. */
  onClose?: () => void;
  /** Inline renders in the page flow for /lab, without the backdrop or the focus trap. */
  inline?: boolean;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A Windows 95 dialog. It traps focus, closes on Escape, and gives focus back when it closes. */
export function Dialog({ title, children, onClose, inline = false }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (inline) return;
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    el?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && close.current) {
        e.preventDefault();
        close.current();
        return;
      }
      if (e.key !== "Tab" || !el) return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const a = items[0];
      const z = items[items.length - 1];
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      before?.focus?.();
    };
  }, [inline]);

  const win = (
    <div ref={box} className="dialog" role="dialog" aria-modal={inline ? undefined : true} aria-labelledby="dlg-h" tabIndex={-1}>
      <Window as="div" title={title} titleId="dlg-h" onClose={onClose} closeLabel="Close this window">
        {children}
      </Window>
    </div>
  );
  if (inline) return win;
  return <div className="backdrop">{win}</div>;
}
