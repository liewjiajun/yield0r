import type { Holding, Portfolio, Suggestion, Venue } from "@/lib/types";
import type { LpPool } from "@/lib/lp-types";
import { directPoolFor, poolName } from "@/lib/client/places";
import { coins, pct, usdWhole, PROTOCOL_NAME } from "@/lib/client/format";
import { CoinLogo, TokenLogo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { Sprite } from "@/components/ui/Sprite";
import { Tip } from "@/components/ui/Tip";
import { TIP } from "@/lib/client/tips";
import { Missing } from "@/components/rates/RateCell";
import { Suggestions } from "./Suggestions";
import "@/components/move/where-to.css";

export interface PoolProps {
  pools?: LpPool[];
  onPool?: (holding: Holding, pool: LpPool) => void;
}

interface Props extends PoolProps {
  portfolio: Portfolio;
  venues: Venue[];
  onMove: (h: Holding, s: Suggestion, v: Venue) => void;
  /** Opens "Where to?" for this holding: the small Other places button. Left out, the button does not show. */
  onChoose?: (h: Holding) => void;
  busy: boolean;
  canSign: boolean;
}

const Dot = () => <span aria-hidden="true">·</span>;

/** "SOL/USDC pool share on Raydium · $2,410 · 12.4 SOL and 1,205 USDC · fee yield 24.46%" */
export function PoolShareLine({ h }: { h: Holding }) {
  const lp = h.lp;
  if (!lp) return null;
  return (
    <p className="hold-line">
      <span className="pool-logos" aria-hidden="true">
        <CoinLogo mint={lp.a.mint} symbol={lp.a.symbol} size={32} />
        <CoinLogo mint={lp.b.mint} symbol={lp.b.symbol} size={32} />
      </span>
      <span>
        {lp.a.symbol}/{lp.b.symbol} pool share on {lp.dex} <Dot />{" "}
        {h.usd === null ? <Missing kind="measured" /> : <span className="num money">{usdWhole(h.usd)}</span>} <Dot />{" "}
        <span className="num money">
          {coins(lp.a.amount)} {lp.a.symbol}
        </span>{" "}
        and{" "}
        <span className="num money">
          {coins(lp.b.amount)} {lp.b.symbol}
        </span>{" "}
        <Dot /> <Tip text={TIP.feeYield}>fee yield</Tip>{" "}
        {lp.feeAprPct === null ? <Missing kind="reported" /> : <span className="num rate">{pct(lp.feeAprPct)}</span>}
      </span>
    </p>
  );
}

/** The pool is a separate choice below the best place, not a suggestion or a gain. */
function PoolOption({ holding, pools, onPool, busy, canSign }: PoolProps & { holding: Holding; busy: boolean; canSign: boolean }) {
  if (!pools || !onPool) return null;
  const choice = directPoolFor(holding, pools);
  if (!choice) return null;
  const { pool, other, rate } = choice;
  const action = canSign ? "Maxx it" : "Practice run";
  return (
    <>
      <p className="wallet-pool-label">Also on liquidity pools</p>
      <div className="sugg wallet-pool">
        <p className="sugg-text">
          <Sprite name="arrow" scale={2} label="" /> <strong>{pool.tokenA.symbol}/{pool.tokenB.symbol} on {pool.dex}</strong>{" "}
          <span className="wallet-fee">
            <Dot /> <span className="num rate">{pct(rate)}</span> yearly <Tip text={TIP.feeYield}>gross fee yield</Tip>
          </span>
          <span className="tag sugg-swap">swaps some {holding.token.symbol} for {other.symbol}</span>
        </p>
        <Button
          onClick={() => onPool(holding, pool)}
          disabled={busy}
          aria-label={`${action}: ${holding.token.symbol} in ${PROTOCOL_NAME[holding.protocol]} to the ${poolName(pool)}`}
        >
          {action}
        </Button>
      </div>
    </>
  );
}

export function Holdings({ portfolio, venues, pools, onPool, onMove, onChoose, busy, canSign }: Props) {
  const byId = new Map(venues.map((v) => [v.id, v]));
  return (
    <ul className="holdings">
      {portfolio.holdings.map((h) => {
        const sugg = portfolio.suggestions.filter((s) => s.holdingId === h.id);
        const where = h.venueId ? (byId.get(h.venueId)?.protocolName ?? PROTOCOL_NAME[h.protocol]) : PROTOCOL_NAME[h.protocol];
        return (
          <li key={h.id} className="holding raised">
            {h.lp ? (
              <PoolShareLine h={h} />
            ) : (
              <p className="hold-line">
                <TokenLogo token={h.token} size={32} />
                <span>
                  <span className="num money">
                    {coins(h.amount)} {h.token.symbol}
                  </span>{" "}
                  in {where} <Dot /> <span className="num money">{usdWhole(h.usd)}</span> <Dot /> earns{" "}
                  {h.rateUnknown ? <Missing kind="measured" /> : <span className="num rate">{h.currentApy === 0 ? "0%" : pct(h.currentApy)}</span>}
                </span>
              </p>
            )}
            {h.lp ? null : <Suggestions holding={h} suggestions={sugg} byId={byId} onMove={onMove} busy={busy} canSign={canSign} />}
            <PoolOption holding={h} pools={pools} onPool={onPool} busy={busy} canSign={canSign} />
            {onChoose ? (
              <div className="hold-other">
                <Button small onClick={() => onChoose(h)} disabled={busy}>
                  Other places
                  <span className="sr"> for {h.lp ? `your ${h.lp.a.symbol}/${h.lp.b.symbol} pool share` : h.token.symbol}</span>
                </Button>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
