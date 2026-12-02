import { Sprite } from "@/components/ui/Sprite";

const NOT_YET = [
  "Borrowing and leveraged positions",
  "Liquidity pool positions",
  "Kamino vaults",
  "Claiming rewards",
  "More protocols",
  "Automatic rebalancing",
  "A phone wallet deep link",
];

/** The under construction strip, with the honest list of what v0.1 does not do. */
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
          <p>yield0r does not do these yet. If your money sits in one of them, it will not show here.</p>
          <ul className="build-list">
            {NOT_YET.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="hazard" aria-hidden="true" />
    </section>
  );
}
