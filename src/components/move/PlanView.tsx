import type { ReactNode } from "react";
import type { MoveLeg, MovePlan, MoveStep, Venue } from "@/lib/types";
import { Sprite } from "@/components/ui/Sprite";
import { RiskList } from "@/components/ui/RiskBadge";
import { CoinLogo } from "@/components/ui/Logo";
import { coins, pct, sol, usdOrUnknown } from "@/lib/client/format";
import type { SpriteName } from "@/lib/client/sprites";

const STEP_SPRITE: Record<MoveStep["kind"], SpriteName> = { withdraw: "step-out", swap: "step-swap", deposit: "step-in" };

/**
 * The logo for one side of the move, from the exact mint in the request. The plan names only the
 * symbol, so the logo shows only when that symbol is the one the request asked for.
 */
function legLogo(leg: MoveLeg | undefined, symbol: string): ReactNode {
  if (!leg || leg.symbol !== symbol) return null;
  return <CoinLogo mint={leg.mint} symbol={symbol} size={24} />;
}

interface Props {
  plan: MovePlan;
  venue: Venue;
  /** The two sides of the request, for the coin logos next to the amounts. */
  legs?: { from: MoveLeg; to: MoveLeg };
}

/** Everything the user must know before signing, in plain lines with the numbers in them. */
export function PlanView({ plan, venue, legs }: Props) {
  const two = plan.transactions.length > 1;
  const loss = plan.costs.swapLossUsd;
  const rentUnsure = plan.warnings.some((w) => w.startsWith("Rent for new accounts could not be measured"));
  return (
    <div className="plan">
      <ol className="plan-steps">
        {plan.steps.map((s, i) => (
          <li key={i} className="plan-step">
            <Sprite name={STEP_SPRITE[s.kind]} scale={2} />
            <span>
              {s.label}
              {two ? <span className="tag">part {s.tx + 1} of {plan.transactions.length}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      <dl className="facts">
        <Fact k="You put in" v={`${coins(plan.inAmount, 6)} ${plan.inSymbol}`} money logo={legLogo(legs?.from, plan.inSymbol)} />
        <Fact
          k="Expected to arrive"
          v={`${coins(plan.outAmountExpected, 6)} ${plan.outSymbol}`}
          money
          logo={legLogo(legs?.to, plan.outSymbol)}
        />
        <Fact k="At least" v={`${coins(plan.outAmountMin, 6)} ${plan.outSymbol}`} money note="If the swap would give less, it cancels itself." />
        {plan.swap ? (
          <Fact
            k="Price impact"
            v={pct(plan.swap.priceImpactPct, 3)}
            note={`Route: ${plan.swap.route.join(", ") || "Jupiter"}. Slippage limit ${pct(plan.swap.slippageBps / 100)}.`}
          />
        ) : null}
        <Fact k="Network fee" v={sol(plan.costs.networkFeeSol)} />
        <Fact
          k="Rent"
          v={rentUnsure && plan.costs.rentSol === 0 ? "not measured" : sol(plan.costs.rentSol)}
          note={plan.costs.rentSol > 0 ? "Held in a new account for you. You get it back if the account is closed." : rentUnsure ? "Part of this move cannot be tested until the first part lands." : undefined}
        />
        {plan.swap ? (
          <Fact
            k={loss !== null && loss < 0 ? "Swap gain" : "Swap loss"}
            v={usdOrUnknown(loss === null ? null : Math.abs(loss))}
            note="The difference between what goes in and what comes out, at market prices."
          />
        ) : null}
        <Fact k="Total cost" v={usdOrUnknown(plan.costs.totalUsd)} money />
      </dl>
      {plan.warnings.map((w) => (
        <p key={w} className="plan-note">
          {w}
        </p>
      ))}
      <h3 className="sub-h">Risks at {venue.name}</h3>
      <RiskList flags={venue.risk} />
    </div>
  );
}

function Fact({ k, v, note, money, logo }: { k: string; v: string; note?: string; money?: boolean; logo?: ReactNode }) {
  const value = <span className={money ? "num money" : "num"}>{v}</span>;
  return (
    <div className="fact">
      <dt>{k}</dt>
      <dd>
        {logo ? (
          <span className="logo-amt">
            {logo}
            {value}
          </span>
        ) : (
          value
        )}
        {note ? <span className="fact-note">{note}</span> : null}
      </dd>
    </div>
  );
}
