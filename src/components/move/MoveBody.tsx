import type { MovePlan } from "@/lib/types";
import { breakEven } from "@/lib/math";
import { Sprite } from "@/components/ui/Sprite";
import { Well } from "@/components/ui/Well";
import { coins } from "@/lib/client/format";
import { stageCount, stagesDone, venueOf, type MoveContext, type MovePhase } from "@/lib/client/move";
import { exposureLine, staysInKind } from "@/lib/client/places";
import { PlanView } from "./PlanView";
import { AmountBox, plannedAmount } from "./AmountBox";
import { Payback } from "./Payback";
import { Yielding } from "@/components/ui/Yielding";
import { Progress } from "./Progress";
import { Done, Partial, Timeout } from "./Outcome";
import { bodyWhere, earnsLine, gotLeast, impactLine, partialHead, STOPPED_WAITING } from "./words";

/** The words for every phase. Money lines are plain and carry their numbers. */
export function phaseText(p: MovePhase, ctx: MoveContext): string {
  const n = p.k === "sending" ? p.plan.transactions.length : 0;
  switch (p.k) {
    case "planning":
      return "Building the plan and testing it on Solana.";
    case "plan":
      if (!p.plan.ok) return "This maxx cannot be made right now.";
      return ctx.practice ? "The practice plan is ready. Nothing can be signed from here." : "The plan is ready. Read it, then approve it in your wallet.";
    case "refresh":
      return "Getting a fresh plan, because prices move.";
    case "requote":
      return "The price moved. Read the new least amount before you approve.";
    case "wallet":
      return "Waiting for your wallet. Approve the maxx there.";
    case "sending":
      return p.landed > p.i ? `Landed ${p.landed} of ${n}.` : `Sending ${p.i + 1} of ${n}.`;
    case "done":
      return `Yieldmaxxed. Your ${coins(p.plan.inAmount)} ${p.plan.inSymbol} moved to ${bodyWhere(ctx)} and you got at least ${gotLeast(p.plan, ctx.request)}. ${earnsLine(ctx)}`.trim();
    case "partial":
      return partialHead(p.plan, p.sigs.length) ?? "The first part landed and the second did not.";
    case "timeout":
      return p.landed > 0 ? `${partialHead(p.plan, p.landed) ?? ""} ${STOPPED_WAITING}`.trim() : STOPPED_WAITING;
    case "failed":
      return "The maxx failed. Nothing moved.";
    case "rejected":
      return "You said no in the wallet. Nothing moved.";
  }
}

/** The money actually moving, in USD: the holding's worth scaled to the planned amount. Else the holding's worth, as before. */
export function movingUsd(holdingUsd: number | null, holdingAmount: string, inAmount: string): number | null {
  const usd = holdingUsd ?? NaN;
  const held = Number(holdingAmount);
  const moving = Number(inAmount);
  const good = (n: number) => Number.isFinite(n) && n > 0;
  return good(usd) && good(held) && good(moving) ? (usd * moving) / held : holdingUsd;
}

/** Payback only for a move that stays in one kind of coin with no pool, as before. Otherwise Details shows the cost alone. */
function payback(plan: MovePlan, ctx: MoveContext) {
  if (!staysInKind(ctx.holding, ctx.to)) return null;
  const v = venueOf(ctx.to);
  const gain = ctx.suggestion?.apyGain ?? (v ? v.rate.apy - (ctx.holding.rateUnknown ? NaN : ctx.holding.currentApy) : NaN);
  return <Payback be={breakEven({ costUsd: plan.costs.totalUsd, amountUsd: movingUsd(ctx.holding.usd, ctx.holding.amount, plan.inAmount), apyGainPct: gain })} />;
}

/** The lines that stay visible under the plan: what you will hold, and a swap that moves the price a lot. */
export function alwaysLines(plan: MovePlan, ctx: MoveContext): string[] {
  return [exposureLine(ctx.holding, ctx.to), impactLine(plan)].filter((x): x is string => x !== null);
}

/** The amount box shows only before anything is sent: a plan, passed or failed, or a failure with no signatures. */
export function showsAmount(p: MovePhase): boolean {
  return p.k === "plan" || (p.k === "failed" && p.sigs.length === 0);
}

interface BodyProps {
  phase: MovePhase;
  ctx: MoveContext;
  /** Plan again for another amount. Left out, there is no amount box. */
  onAmount?: (amount: string) => void;
  /** What the amount field starts with, for /lab samples only. */
  amountDraft?: string;
}

export function MoveBody({ phase, ctx, onAmount, amountDraft }: BodyProps) {
  const p = phase;
  const plan = "plan" in p ? p.plan : null;
  const box =
    onAmount && showsAmount(p) ? (
      <AmountBox
        key={`${ctx.request.amount}:${plan?.inAmount ?? ""}`}
        holding={ctx.holding}
        planned={plannedAmount(ctx.holding, plan?.ok ? plan.inAmount : undefined, ctx.request.amount)}
        onAmount={onAmount}
        draft={amountDraft}
        asked={ctx.request.amount}
      />
    ) : null;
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
      <>
        {box}
        <Well role="alert" className="state">
          <Sprite name="bad" scale={2} label="" />
          <span>{p.plan.error ?? "The plan failed its test run on Solana."} Nothing was sent.</span>
        </Well>
      </>
    );
  }
  const total = stageCount(plan);
  const inFlight = p.k === "wallet" || p.k === "sending" || p.k === "done" || p.k === "partial" || p.k === "timeout";
  return (
    <>
      {box}
      {p.k === "done" && !ctx.practice ? <Yielding /> : null}
      {p.k === "done" ? <Done plan={p.plan} sigs={p.sigs} ctx={ctx} /> : null}
      {p.k === "partial" ? <Partial plan={p.plan} sigs={p.sigs} /> : null}
      {p.k === "timeout" ? <Timeout plan={p.plan} sigs={p.sigs} landed={p.landed} /> : null}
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
          Maxxing <span className="num money">{coins(plan.inAmount)} {plan.inSymbol}</span> to {bodyWhere(ctx)}, in{" "}
          {plan.transactions.length === 1 ? "one transaction" : `${plan.transactions.length} transactions`}.
        </p>
      ) : null}
      {inFlight ? <Progress done={stagesDone(p)} total={total} label={phaseText(p, ctx)} /> : null}
      {p.k === "wallet" ? (
        <p className="next blink-wrap">
          <Sprite name="arrow" scale={2} label="" /> <span className="blink">Approve the maxx in your wallet.</span>
        </p>
      ) : null}
      {p.k === "sending" ? (
        <p className="next">
          <Sprite name="hourglass" scale={2} label="" /> {phaseText(p, ctx)} Keep this page open.
        </p>
      ) : null}
      {plan && plan.ok && (p.k === "plan" || p.k === "requote" || p.k === "refresh" || p.k === "rejected") ? (
        <PlanView plan={plan} legs={ctx.request} always={alwaysLines(plan, ctx)} more={payback(plan, ctx)} />
      ) : null}
    </>
  );
}
