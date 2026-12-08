import Link from "next/link";
import "./pools.css";

/** The way from the rates to the full pool comparison. Pools are compare only and never join Top yields or wallet totals. */
export function PoolsLink() {
  return (
    <section className="pools-link grey raised" aria-labelledby="pools-link-h">
      <div className="pools-link-text">
        <h2 className="sub-h" id="pools-link-h">
          Liquidity pools
        </h2>
        <p>See every pool with its fees and volume.</p>
      </div>
      <Link className="btn raised" href="/pools">
        <span className="btn-label">Compare pools</span>
      </Link>
    </section>
  );
}
