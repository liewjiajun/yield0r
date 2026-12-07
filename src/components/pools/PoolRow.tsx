"use client";

import { useId, useState } from "react";
import type { LpPool } from "@/lib/lp-types";
import { CoinLogo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { Fig, PoolDetails } from "./PoolDetails";
import { feeYieldPct, pairName, percent, usdSize } from "./view";

/**
 * One pool as one table row: pair, exchange, fee yield, liquidity, volume and incentives. Everything
 * else sits in a details row under it, in the page but hidden until the Details button opens it.
 */
export function PoolRow({ pool, now }: { pool: LpPool; now?: number }) {
  const [open, setOpen] = useState(false);
  // The chart fetches only after a click inside it, so it is mounted once the details are first opened.
  const [seen, setSeen] = useState(false);
  const bodyId = useId();
  const name = pairName(pool);
  const toggle = () => {
    setOpen(!open);
    setSeen(true);
  };
  return (
    <tbody className="pool">
      <tr className="pool-row">
        <th scope="row" className="p-pair">
          <span className="pool-name">
            <span className="pool-logos" aria-hidden="true">
              <CoinLogo mint={pool.tokenA.mint} symbol={pool.tokenA.symbol} size={24} />
              <CoinLogo mint={pool.tokenB.mint} symbol={pool.tokenB.symbol} size={24} />
            </span>
            <span>{name}</span>
          </span>
          <span className="pool-dex">{pool.dex}</span>
        </th>
        <td className="p-fee" data-label="Fee yield">
          <Fig text={percent(feeYieldPct(pool), 2)} className="rate" />
        </td>
        <td className="p-tvl" data-label="Liquidity">
          <Fig text={usdSize(pool.tvlUsd)} />
        </td>
        <td className="p-vol" data-label="Volume, 24h">
          <Fig text={usdSize(pool.volume24hUsd)} />
        </td>
        <td className="p-inc" data-label="Incentives">
          <Fig text={percent(pool.rewardAprPct, 2)} />
        </td>
        <td className="p-more">
          <Button small onClick={toggle} aria-expanded={open} aria-controls={bodyId}>
            {open ? "Hide" : "Details"}
            <span className="sr"> for {name} on {pool.dex}</span>
          </Button>
        </td>
      </tr>
      <tr className="pool-body-row" id={bodyId} hidden={!open}>
        <td colSpan={6}>
          <PoolDetails pool={pool} now={now} history={seen} />
        </td>
      </tr>
    </tbody>
  );
}
