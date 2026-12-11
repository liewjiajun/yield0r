import { Sprite } from "@/components/ui/Sprite";
import { Yielding } from "@/components/ui/Yielding";
import type { SpriteName } from "@/lib/client/sprites";
import "@/components/app/ux.css";

const STEPS: { sprite: SpriteName; head: string; text: string }[] = [
  { sprite: "step-out", head: "1. Take it out", text: "It leaves its current place, if lent out." },
  { sprite: "step-swap", head: "2. Swap if needed", text: "Jupiter swaps to the right coin." },
  { sprite: "step-in", head: "3. Put it in", text: "Your wallet signs once." },
];

/** The longer words for each step, inside the same fold. */
const MORE = [
  "If your coin is in Jupiter Lend or Kamino Lend, yield0r takes it out first.",
  "If the new place uses a different coin, Jupiter swaps your coin. The plan shows the minimum quantity that you get.",
  "You approve one time in your wallet. A maxx can have 1, 2 or 3 transactions.",
  "yield0r tests each plan on Solana before it shows the plan to you. You cannot sign a plan that fails the test.",
  "yield0r does not take a fee.",
];

/** One closed fold: the three steps and the longer words sit inside it, so the yields come sooner. */
export function HowItWorks() {
  return (
    <section className="how" aria-label="How yieldmaxxing works">
      <details className="fold how-fold">
        <summary>
          <span className="fold-label">How yieldmaxxing works</span>
        </summary>
        <ol className="how-steps">
          {STEPS.map((s) => (
            <li key={s.head} className="how-step">
              <Sprite name={s.sprite} scale={4} label="" />
              <div>
                <h3 className="how-h">{s.head}</h3>
                <p>{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <Yielding />
        <div className="how-note">
          <h3 className="how-h">More on yieldmaxxing</h3>
          <ul className="dots">
            {MORE.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      </details>
    </section>
  );
}
