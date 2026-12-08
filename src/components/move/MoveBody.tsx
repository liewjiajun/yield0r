import type { MovePlan } from "@/lib/types";
import { breakEven } from "@/lib/math";
import { Sprite } from "@/components/ui/Sprite";
import { Well } from "@/components/ui/Well";
import { coins, pct } from "@/lib/client/format";
import { stageCount, stagesDone, type MoveContext, type MovePhase } from "@/lib/client/move";
import { PlanView } from "./PlanView";
import { Payback } from "./Payback";
import { Progress } from "./Progress";

/** The words for every phase. Money lines are plain and carry their numbers. */
export function phaseText(p: MovePhase, ctx: MoveContext): string {
  const n = p.k === "sending" ? p.plan.transactions.length : 0;
  switch (p.k) {
    case "planning":
      return "Building the plan and testing it on Solana.";
    case "plan":
      if (!p.plan.ok) return "This move cannot be made right now.";
      return ctx.practice ? "The practice plan is ready. Nothing can be signed from here." : "The plan is ready. Read it, then approve it in your wallet.";
    case "refresh":
      return "Getting a fresh plan, because prices move.";
    case "requote":
      return "The price moved. Read the new least amount before you approve.";
    case "wallet":
      return "Waiting for your wallet. Approve the move there.";
    case "sending":
      return p.landed > p.i ? `Landed ${p.landed} of ${n}.` : `Sending ${p.i + 1} of ${n}.`;
    case "done":
      return `Done. You moved ${coins(p.plan.inAmount)} ${p.plan.inSymbol} to ${ctx.venue.name} and got at least ${coins(p.plan.outAmountMin)} ${p.plan.outSymbol}. ${earnsLine(ctx)}`;
    case "partial":
      return "The first part landed and the second did not.";
    case "failed":
      return "The move failed. Nothing moved.";
    case "rejected":
      return "You said no in the wallet. Nothing moved.";
  }
}

/** What the finished move earns now, against what it earned before when that is known. */
function earnsLine(ctx: MoveContext): string {
  const now = pct(ctx.venue.rate.apy);
  if (ctx.holding.rateUnknown || ctx.holding.currentApy <= 0) return `It now earns ${now} a year.`;
  return `It now earns ${now} a year instead of ${pct(ctx.holding.currentApy)}.`;
}

function tx(sig: string) {
  return (
    <a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noopener noreferrer">
      See it on Solscan
    </a>
  );
}

function payback(plan: MovePlan, ctx: MoveContext) {
  return breakEven({ costUsd: plan.costs.totalUsd, amountUsd: ctx.holding.usd, apyGainPct: ctx.suggestion.apyGain });
}

export function MoveBody({ phase, ctx }: { phase: MovePhase; ctx: MoveContext }) {
  const p = phase;
  if (p.k === "planning") {
    return (
      <Well role="status" className="state">
        <Sprite name="hourglass" scale={4} />
        <span>Building the plan and testing it on Solana. This takes a few seconds.</span>
      </Well>
    );
  }
  if ((p.k === "plan" || p.k === "failed") && p.plan && !p.plan.ok) {
    return (
      <Well role="alert" className="state">
        <Sprite name="bad" scale={2} label="" />
        <span>{p.plan.error ?? "The plan failed its test run on Solana."} Nothing was sent.</span>
      </Well>
    );
  }
  const plan = "plan" in p ? p.plan : null;
  const total = stageCount(plan);
  const inFlight = p.k === "wallet" || p.k === "sending" || p.k === "done" || p.k === "partial";
  return (
    <>
      {p.k === "done" ? (
        <Well role="status" className="state good">
          <Sprite name="coin" scale={4} label="" />
          <span>
            Done. You moved <span className="num money">{coins(p.plan.inAmount)} {p.plan.inSymbol}</span> to {ctx.venue.name} and got at least{" "}
            <span className="num money">{coins(p.plan.outAmountMin)} {p.plan.outSymbol}</span>.{" "}
            {earnsLine(ctx)}{" "}
            {p.sigs.length > 0 ? tx(p.sigs[p.sigs.length - 1]) : null}
          </span>
        </Well>
      ) : null}
      {p.k === "partial" ? (
        <Well role="alert" className="state">
          <Sprite name="bad" scale={2} label="" />
          <span>
            The first part landed and the second did not. Your money is in your wallet as{p.plan.swap ? " at least" : ""}{" "}
            <span className="num money">
              {coins(p.plan.outAmountMin)} {p.plan.outSymbol}
            </span>
            . Nothing is lost. You can try the deposit again. {p.sigs[0] ? tx(p.sigs[0]) : null}
          </span>
        </Well>
      ) : null}
      {p.k === "failed" ? (
        <Well role="alert" className="state">
          <Sprite name="bad" scale={2} label="" />
          <span>{p.error}</span>
        </Well>
      ) : null}
      {p.k === "rejected" ? (
        <Well role="status" className="state">
          <span>You said no in the wallet. Nothing moved. You can approve again whenever you like.</span>
        </Well>
      ) : null}
      {p.k === "requote" ? (
        <Well role="alert" className="state warn">
          <span>
            Prices moved since you read the plan. The least you get is now{" "}
            <span className="num money">
              {coins(p.plan.outAmountMin, 6)} {p.plan.outSymbol}
            </span>
            , down from {coins(p.shownMin, 6)}. Approve again if that is fine.
          </span>
        </Well>
      ) : null}
      {inFlight && plan && p.k !== "done" ? (
        <p>
          Moving <span className="num money">{coins(plan.inAmount)} {plan.inSymbol}</span> to {ctx.venue.name}, in{" "}
          {plan.transactions.length === 1 ? "one transaction" : `${plan.transactions.length} transactions`}.
        </p>
      ) : null}
      {inFlight ? <Progress done={stagesDone(p)} total={total} label={phaseText(p, ctx)} /> : null}
      {p.k === "wallet" ? (
        <p className="next blink-wrap">
          <Sprite name="arrow" scale={2} label="" /> <span className="blink">Approve the move in your wallet.</span>
        </p>
      ) : null}
      {p.k === "sending" ? (
        <p className="next">
          <Sprite name="hourglass" scale={2} label="" /> {phaseText(p, ctx)} Keep this page open.
        </p>
      ) : null}
      {plan && plan.ok && (p.k === "plan" || p.k === "requote" || p.k === "refresh" || p.k === "rejected") ? (
        <>
          <PlanView plan={plan} venue={ctx.venue} legs={ctx.request} />
          <Payback be={payback(plan, ctx)} />
        </>
      ) : null}
    </>
  );
}
