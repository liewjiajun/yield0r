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
  "If your coin sits in Jupiter Lend or Kamino Lend, it is withdrawn first. Coins idle in your wallet skip this.",
  "When the better place takes a different coin of the same kind, Jupiter swaps it. You see the least you will get before you sign.",
  "The coin goes into the new place. Your wallet asks you once, even when the maxx needs two transactions.",
  "Before you see a plan, it is tested on Solana. A plan that fails the test is never offered for signing.",
  "yield0r adds no fee of its own.",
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
