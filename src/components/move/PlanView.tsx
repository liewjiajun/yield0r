"use client";

import { useId, useState, type ReactNode } from "react";
import type { MoveLeg, MovePlan, MoveRequest, MoveStep, RiskFlag } from "@/lib/types";
import { Sprite } from "@/components/ui/Sprite";
import { RiskBadge, RiskList } from "@/components/ui/RiskBadge";
import { RiskWord } from "@/components/ui/RiskWord";
import { Tip } from "@/components/ui/Tip";
import { TIP } from "@/lib/client/tips";
import { Button } from "@/components/ui/Button";
import { CoinLogo } from "@/components/ui/Logo";
import { coins, pct, sol, usdOrUnknown } from "@/lib/client/format";
import type { SpriteName } from "@/lib/client/sprites";
import { getAbout, leftoverLine } from "./words";

// Server notes that only repeat a row shown above, so the plan does not say the same thing twice.
const REPEATS = ["Rent for new accounts could not be measured", "is locked as rent in new accounts", "more than it takes. The total counts", "What it does not take, about", "Both coins come back to your wallet"];

const STEP_SPRITE: Record<MoveStep["kind"], SpriteName> = { withdraw: "step-out", swap: "step-swap", deposit: "step-in" };

/**
 * The logo for one side of the move, from the exact mint in the request. The plan names only the
 * symbol, so the logo shows only when that symbol is the one the request asked for.
 */
function legLogo(leg: MoveLeg | undefined, symbol: string): ReactNode {
  if (!leg || leg.symbol !== symbol || leg.protocol === "raydium-lp") return null;
  return <CoinLogo mint={leg.mint} symbol={symbol} size={24} />;
}

interface Props {
  plan: MovePlan;
  /** The destination's risk flags. A pool or the wallet has none of its own. */
  venue?: { risk: RiskFlag[] };
  /** The two sides of the request, for the coin logos next to the amounts. */
  legs?: { from: MoveLeg; to: MoveLeg } & Partial<Pick<MoveRequest, "exitBoth">>;
  /** Lines that stay visible under the three facts: what you will hold, a large price move. */
  always?: string[];
}

/**
 * The plan in three lines: what goes in, what comes out, what it costs. Everything else (minimum,
 * price impact, fees, deposit, risks, payback) sits behind one Details button.
 */
export function PlanView({ plan, venue, legs, more, always = [] }: Props & { more?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const two = plan.transactions.length > 1;
  const loss = plan.costs.swapLossUsd;
  const rentUnsure = plan.warnings.some((w) => w.startsWith("Rent for new accounts could not be measured"));
  const risk = venue?.risk ?? [];
  const danger = risk.filter((f) => f.level === "danger");
  const about = getAbout(plan, legs);
  const left = leftoverLine(plan);
  return (
    <div className="plan">
      <dl className="facts">
        <Fact k="You put in" v={`${coins(plan.inAmount, 6)} ${plan.inSymbol}`} money logo={legLogo(legs?.from, plan.inSymbol)} />
        <Fact
          k="You get about"
          tip={TIP.getAbout}
          v={about ?? `${coins(plan.outAmountExpected, 6)} ${plan.outSymbol}`}
          money
          logo={about ? null : legLogo(legs?.to, plan.outSymbol)}
        />
        <Fact k="Cost" tip={TIP.cost} v={usdOrUnknown(plan.costs.totalUsd)} money />
      </dl>
      {always.map((line) => (
        <p key={line} className="plan-hold">
          <RiskBadge level="caution" /> <span>{line}</span>
        </p>
      ))}
      {danger.length > 0 ? <RiskList flags={danger} /> : null}
      <p className="plan-more">
        <Button small onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={bodyId}>
          {open ? "Hide details" : "Details"}
        </Button>
        <RiskWord flags={risk} className="plan-risk" />
      </p>
      {open ? (
      <div id={bodyId} className="plan-details">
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
          <Fact k="At least" tip={TIP.atLeast} v={`${coins(plan.outAmountMin, 6)} ${plan.outSymbol}`} money />
          {plan.swap ? (
            <Fact k="Price impact" tip={TIP.priceImpact} v={pct(plan.swap.priceImpactPct, 3)} note={`Slippage limit ${pct(plan.swap.slippageBps / 100)}.`} />
          ) : null}
          <Fact k="Network fee" tip={TIP.networkFee} v={sol(plan.costs.networkFeeSol)} />
          {plan.costs.rentSol > 0 || rentUnsure ? (
            <Fact
              k="Refundable deposit"
              tip={TIP.deposit}
              v={rentUnsure && plan.costs.rentSol === 0 ? "not measured" : sol(plan.costs.rentSol)}
            />
          ) : null}
          {plan.swap && loss !== null && loss > 0 ? <Fact k="Swap loss" v={usdOrUnknown(loss)} /> : null}
        </dl>
        {plan.warnings.filter((w) => !REPEATS.some((r) => w.includes(r))).map((w) => (
          <p key={w} className="plan-note">
            {w}
          </p>
        ))}
        {left ? <p className="plan-note">{left}</p> : null}
        {risk.length > danger.length ? <RiskList flags={risk.filter((f) => f.level !== "danger")} /> : null}
        {more}
      </div>
      ) : null}
    </div>
  );
}

function Fact({ k, v, note, money, logo, tip }: { k: string; v: string; note?: string; money?: boolean; logo?: ReactNode; tip?: string }) {
  const value = <span className={money ? "num money" : "num"}>{v}</span>;
  return (
    <div className="fact">
      <dt>{tip ? <Tip text={tip}>{k}</Tip> : k}</dt>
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
