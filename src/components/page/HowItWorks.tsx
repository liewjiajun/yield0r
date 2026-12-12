import { Yielding } from "@/components/ui/Yielding";
import "@/components/app/ux.css";

const MORE = [
  "You can paste a wallet address for a practice run. You cannot approve a maxx with an address alone.",
  "If you lent the coin, the plan takes it out first.",
  "Some plans include a swap. A swap changes one coin into another. The plan shows the minimum amount you can get from the swap.",
  "yield0r tests the plan on Solana. You cannot sign a plan that fails the test.",
  "You approve the maxx once in your wallet. A maxx can include up to three transactions.",
  "yield0r does not charge a fee. You pay network fees on Solana.",
];

export function HowItWorks() {
  return (
    <section className="how" aria-labelledby="how-heading">
      <h2 className="section-h" id="how-heading">How yieldmaxxing works</h2>
      <ol className="how-steps">
        <li className="how-step">
          <h3 className="how-h">1. Check your coins</h3>
          {/* Use the original pixel art without resampling it for each device. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/wojak/tabs.png" width={96} height={96} alt="Wojak checks his coins on a computer" />
          <p>Connect your wallet to see what each coin earns.</p>
        </li>
        <li className="how-step">
          <h3 className="how-h">2. Choose a place</h3>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/wojak/squint.png" width={96} height={96} alt="Wojak compares rates with a magnifying glass" />
          <p>Select Other places to compare rates for your coin.</p>
        </li>
        <li className="how-step">
          <h3 className="how-h">3. Review the plan</h3>
          <p>Check the amount and fees. Approve in your wallet.</p>
          <Yielding />
        </li>
      </ol>
      <details className="fold how-fold">
        <summary><span className="fold-label">More on yieldmaxxing</span></summary>
        <div className="how-note">
          <ul className="dots">
            {MORE.map((x) => <li key={x}>{x}</li>)}
          </ul>
        </div>
      </details>
    </section>
  );
}
