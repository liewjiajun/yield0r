import type { ReactNode } from "react";
import { Sprite } from "@/components/ui/Sprite";
import { ThemeSwitch } from "./ThemeSwitch";

/**
 * The first screen: wordmark at 4x, what the site does in one line, and the odometer slot. The theme
 * button sits in the upper right of every page with a header. The tools row holds the page's own tools
 * (Stop animations).
 */
export function Header({ odometer, tools }: { odometer: ReactNode; tools?: ReactNode }) {
  return (
    <header className="top">
      <div className="top-brand">
        <h1 className="top-name">
          <Sprite name="wordmark" scale={4} label="yield0r" />
        </h1>
        <p className="top-line">Find where your Solana coins earn more. Move them with one approval.</p>
      </div>
      <div className="top-theme">
        <ThemeSwitch />
      </div>
      <div className="top-odo">{odometer}</div>
      <div className="top-tools">
        <a className="btn raised btn-small" href="#compare-rates"><span className="btn-label">Compare rates</span></a>
        {tools}
      </div>
    </header>
  );
}

interface CounterProps {
  label: string;
  children: ReactNode;
  note: ReactNode;
}

/** The hit counter frame: a label in the webmaster's voice, the digits, and where the number came from. */
export function Counter({ label, children, note }: CounterProps) {
  return (
    <div className="counter">
      <p className="counter-label">{label}</p>
      {children}
      <p className="counter-note" aria-live="polite">
        {note}
      </p>
    </div>
  );
}
