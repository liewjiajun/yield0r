import { Button } from "@/components/ui/Button";
import type { MoveContext, MovePhase } from "@/lib/client/move";
import { Dialog } from "./Dialog";
import { MoveBody } from "./MoveBody";

interface Props {
  ctx: MoveContext;
  phase: MovePhase;
  onApprove: () => void;
  onClose: () => void;
  inline?: boolean;
  sample?: boolean;
}

/** The move dialog: the plan, then one approval, then the progress. */
export function MoveDialog({ ctx, phase, onApprove, onClose, inline, sample }: Props) {
  const p = phase;
  const busy = p.k === "planning" || p.k === "refresh" || p.k === "wallet" || p.k === "sending";
  const canApprove = !ctx.practice && "plan" in p && p.plan !== null && p.plan.ok && (p.k === "plan" || p.k === "requote" || p.k === "rejected");
  const verb = ctx.practice ? "Practice run: move" : "Move";
  const end = ctx.venue.protocol === "lst" ? ctx.venue.receipt : ctx.venue.deposit;
  const coin = end && end.symbol !== ctx.holding.token.symbol ? `${ctx.holding.token.symbol} to ${end.symbol}` : ctx.holding.token.symbol;
  const where = ctx.venue.protocol === "lst" ? `${ctx.venue.protocolName} staking` : ctx.venue.protocolName;
  const title = `${verb} ${coin} ${ctx.venue.protocol === "lst" ? "with" : "into"} ${where}${sample ? " (sample)" : ""}`;
  const finished = p.k === "done" || p.k === "partial" || p.k === "failed";
  const failedPlan = "plan" in p && p.plan !== null && !p.plan.ok;
  return (
    <Dialog title={title} onClose={busy ? undefined : onClose} inline={inline}>
      {ctx.practice ? (
        <p className="practice">
          Practice run. This address was pasted, so nothing can be signed. The numbers are real and the plan was tested on
          Solana.
        </p>
      ) : null}
      <div className="dlg-body">
        <MoveBody phase={p} ctx={ctx} />
      </div>
      <div className="dlg-actions">
        {canApprove && !failedPlan ? (
          <Button kind="primary" onClick={onApprove}>
            {p.k === "requote" ? "Approve the new amount" : "Approve in wallet"}
          </Button>
        ) : null}
        {busy ? null : <Button onClick={onClose}>{finished ? "Close" : "Cancel"}</Button>}
      </div>
    </Dialog>
  );
}
