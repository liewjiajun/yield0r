import type { ReactNode } from "react";
import { Sprite } from "@/components/ui/Sprite";
import { Tip } from "@/components/ui/Tip";
import { ThemeSwitch } from "./ThemeSwitch";

/**
 * The first screen: wordmark at 4x, what the site does in one line, and the odometer slot. The theme
 * button sits in the upper right of every page with a header. The tools row holds the
 * page's own links.
 */
export function Header({ odometer, tools }: { odometer: ReactNode; tools?: ReactNode }) {
  return (
    <header className="top">
      <div className="top-brand">
        <h1 className="top-name">
          <Sprite name="wordmark" scale={4} label="yield0r" />
        </h1>
        <p className="top-line">Find where your Solana coins earn more. Maxx them with one approval.</p>
      </div>
      <div className="top-theme">
        <ThemeSwitch />
      </div>
      <div className="top-odo">{odometer}</div>
      {tools ? <div className="top-tools">{tools}</div> : null}
    </header>
  );
}

interface CounterProps {
  label: string;
  children: ReactNode;
  note: ReactNode;
  tip?: string;
  /** The place's logo, shown before the note. */
  logo?: ReactNode;
  /** One button after the note, such as "Maxx here". */
  action?: ReactNode;
}

/** The hit counter frame: a label in the webmaster's voice, the digits, and where the number came from. */
export function Counter({ label, children, note, tip, logo, action }: CounterProps) {
  return (
    <div className={logo || action ? "counter counter-place" : "counter"}>
      <p className="counter-label">{tip ? <Tip text={tip}>{label}</Tip> : label}</p>
      {children}
      <div className="counter-foot">
        <p className="counter-note" aria-live="polite">
          {logo}
          <span>{note}</span>
        </p>
        {action}
      </div>
    </div>
  );
}
