import type { ReactNode } from "react";
import type { Holding } from "@/lib/types";
import { Sprite } from "@/components/ui/Sprite";
import { CoinLogo, TokenLogo } from "@/components/ui/Logo";
import { Tip } from "@/components/ui/Tip";
import { pct, points } from "@/lib/client/format";
import { TIP } from "@/lib/client/tips";
import { walletCoin, type Destination } from "@/lib/client/move";
import { poolName, staysInKind, venueCoin } from "@/lib/client/places";
import { poolYield } from "./words";

/** Where the money earns now, in plain words. */
function fromName(h: Holding): string {
  if (h.lp) return `Your ${h.lp.a.symbol}/${h.lp.b.symbol} pool share`;
  if (h.protocol === "lst") return `Your staked ${h.token.symbol}`;
  if (h.protocol === "wallet") return `Your ${h.token.symbol} in your wallet`;
  return `Your ${h.token.symbol} on ${h.protocol === "kamino-lend" ? "Kamino Lend" : "Jupiter Lend"}`;
}

function Pair({ a, b }: { a: { mint: string; symbol: string }; b: { mint: string; symbol: string } }) {
  return (
    <span className="pool-logos" aria-hidden="true">
      <CoinLogo mint={a.mint} symbol={a.symbol} size={24} />
      <CoinLogo mint={b.mint} symbol={b.symbol} size={24} />
    </span>
  );
}

const rateOrMissing = (n: number | null, missing: string) => <span className="num rate">{n === null ? missing : pct(n)}</span>;

/** The two rates side by side, so the reason for the move is on screen in every phase. */
export function MoveRates({ holding, to }: { holding: Holding; to: Destination }) {
  const lp = holding.lp;
  const now = lp ? (lp.feeAprPct ?? null) : holding.rateUnknown ? null : holding.currentApy;
  const nowMissing = lp ? "not reported" : "not measured";
  const fromLogo = lp ? <Pair a={lp.a} b={lp.b} /> : <TokenLogo token={holding.token} size={24} />;
  const fromKey = lp ? (
    <>
      {fromName(holding)} <Tip text={TIP.feeYield}>fee yield</Tip>
    </>
  ) : (
    `${fromName(holding)} earns`
  );

  let toKey: ReactNode;
  let toLogo: ReactNode;
  let toRate: number | null;
  let toMissing = "not measured";
  if (to.kind === "venue") {
    const v = to.venue;
    const coin = venueCoin(v);
    toKey = `${v.protocol === "lst" ? `${coin.symbol} staking` : v.name} earns`;
    toLogo = <TokenLogo token={coin} size={24} />;
    toRate = v.rateUnknown ? null : v.rate.apy;
  } else if (to.kind === "pool") {
    toKey = (
      <>
        The {poolName(to.pool)} <Tip text={TIP.feeYield}>fee yield</Tip>
      </>
    );
    toLogo = <Pair a={to.pool.tokenA} b={to.pool.tokenB} />;
    toRate = poolYield(to);
    toMissing = "not reported";
  } else if (to.kind === "wallet" && walletCoin(holding)) {
    const back = walletCoin(holding)!;
    toKey = `${back.symbol} in your wallet earns`;
    toLogo = <CoinLogo mint={back.mint} symbol={back.symbol} size={24} />;
    toRate = 0;
  } else {
    toKey = `${lp ? `${lp.a.symbol} and ${lp.b.symbol}` : "Coins"} in your wallet earn`;
    toLogo = lp ? <Pair a={lp.a} b={lp.b} /> : null;
    toRate = 0;
  }
  // A gain is only stated inside one kind of coin: never a pool's fee yield against interest, nor a dollar
  // rate against a SOL rate.
  const gain = staysInKind(holding, to) && now !== null && toRate !== null ? toRate - now : null;
  return (
    <div className="mv-rates dark">
      <p className="mv-rate">
        <span className="mv-rate-k">{fromKey}</span>
        <span className="logo-amt">
          {fromLogo}
          {rateOrMissing(now, nowMissing)}
        </span>
      </p>
      <Sprite name="arrow" scale={2} label="moves to" />
      <p className="mv-rate">
        <span className="mv-rate-k">{toKey}</span>
        <span className="logo-amt">
          {toLogo}
          {rateOrMissing(toRate, toMissing)}
        </span>
      </p>
      {gain !== null && gain > 0 ? <p className="mv-gain"><span className="num">{points(gain)}</span> more a year</p> : null}
    </div>
  );
}
