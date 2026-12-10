import type { MovePlan } from "@/lib/types";
import { Sprite } from "@/components/ui/Sprite";
import { Well } from "@/components/ui/Well";
import { coins } from "@/lib/client/format";
import type { MoveContext } from "@/lib/client/move";
import { bodyWhere, earnsLine, gotLeast, partialHead, STOPPED_WAITING } from "./words";

function Scan({ sig, label = "See it on Solscan" }: { sig: string | undefined; label?: string }) {
  if (!sig) return null;
  return (
    <a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
}

export function Done({ plan, sigs, ctx }: { plan: MovePlan; sigs: string[]; ctx: MoveContext }) {
  return (
    <Well role="status" className="state good">
      <Sprite name="coin" scale={4} label="" />
      <span>
        Yieldmaxxed. Your <span className="num money">{coins(plan.inAmount)} {plan.inSymbol}</span> moved to {bodyWhere(ctx)} and you got at least{" "}
        <span className="num money">{gotLeast(plan, ctx.request)}</span>.{" "}
        {earnsLine(ctx)}{" "}
        <Scan sig={sigs[sigs.length - 1]} />
      </span>
    </Well>
  );
}

/**
 * Part of the move landed. With the plan's own words for where the money waits, they are used; an old plan
 * keeps the sentence for two transactions.
 */
function PartialWords({ plan, landed, retry }: { plan: MovePlan; landed: number; retry: boolean }) {
  const head = partialHead(plan, landed);
  if (head) return <>{head}</>;
  return (
    <>
      The first part landed and the second did not. Your money is in your wallet as{plan.swap ? " at least" : ""}{" "}
      <span className="num money">
        {coins(plan.outAmountMin)} {plan.outSymbol}
      </span>
      . Nothing is lost.{retry ? " You can try the deposit again." : ""}
    </>
  );
}

export function Partial({ plan, sigs }: { plan: MovePlan; sigs: string[] }) {
  return (
    <Well role="alert" className="state">
      <Sprite name="bad" scale={2} label="" />
      <span>
        <PartialWords plan={plan} landed={sigs.length} retry /> <Scan sig={sigs[sigs.length - 1]} />
      </span>
    </Well>
  );
}

/** yield0r stopped waiting. It never says nothing moved, because the transaction may still land. */
export function Timeout({ plan, sigs, landed }: { plan: MovePlan; sigs: string[]; landed: number }) {
  const n = plan.transactions.length;
  return (
    <Well role="alert" className="state warn">
      <Sprite name="hourglass" scale={2} label="" />
      <span>
        {landed > 0 ? (
          <>
            <PartialWords plan={plan} landed={landed} retry={false} /> <Scan sig={sigs[landed - 1]} label={`See part ${landed} on Solscan`} />{" "}
          </>
        ) : null}
        {STOPPED_WAITING}{" "}
        <Scan sig={sigs[landed]} label={landed > 0 ? `See part ${landed + 1} of ${n} on Solscan` : "See it on Solscan"} />
      </span>
    </Well>
  );
}
