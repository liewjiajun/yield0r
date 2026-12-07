import { Sprite } from "@/components/ui/Sprite";
import "@/components/app/ux.css";

const NOT_YET = [
  "Borrowing and leveraged positions",
  "Deposits, withdrawals and wallet positions in liquidity pools",
  "Kamino vaults",
  "Claiming rewards",
  "More protocols",
  "Automatic rebalancing",
  "A phone wallet deep link",
];

/** The under construction strip: one line, with the honest list of what v0.1 does not do one click away. */
export function StillBuilding() {
  return (
    <section className="build" aria-labelledby="build-h">
      <div className="hazard" aria-hidden="true" />
      <div className="build-body">
        <Sprite name="sign" scale={4} />
        <div>
          <h2 className="section-h" id="build-h">
            Still being built
          </h2>
          <p>Some places are not covered yet. Money in them will not show here.</p>
          <details className="fold">
            <summary>
              <span className="fold-label">What is not covered</span>
            </summary>
            <ul className="build-list">
              {NOT_YET.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </details>
        </div>
      </div>
      <div className="hazard" aria-hidden="true" />
    </section>
  );
}
