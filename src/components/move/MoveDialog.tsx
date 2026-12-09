import { Button } from "@/components/ui/Button";
import type { MoveContext, MovePhase } from "@/lib/client/move";
import { Dialog } from "./Dialog";
import { MoveBody } from "./MoveBody";
import { MoveRates } from "./MoveRates";
import { moveTitle } from "./words";
import "@/components/app/ux.css";

interface Props {
  ctx: MoveContext;
  phase: MovePhase;
  onApprove: () => void;
  onClose: () => void;
  inline?: boolean;
  sample?: boolean;
  /** True when the address was pasted. False with ctx.practice means a connected wallet that cannot sign the move. */
  pasted?: boolean;
  /** Back to "Where to?". Only a move picked there has it; a move from a suggestion does not. */
  onBack?: () => void;
  /** Plan again for another amount. Left out, the dialog has no amount box, as before. */
  onAmount?: (amount: string) => void;
  /** What the amount field starts with, for /lab samples only. */
  amountDraft?: string;
}

/** The one practice line: what it is, why, and how to make the move for real. */
export function practiceLine(pasted: boolean): string {
  return pasted
    ? "Practice run. A pasted address cannot sign. Connect the wallet to make this move."
    : "Practice run. This wallet cannot sign several transactions in one approval, which yield0r needs.";
}

/** The move dialog: the plan, then one approval, then the progress. */
export function MoveDialog({ ctx, phase, onApprove, onClose, inline, sample, pasted = true, onBack, onAmount, amountDraft }: Props) {
  const p = phase;
  const busy = p.k === "planning" || p.k === "refresh" || p.k === "wallet" || p.k === "sending";
  const failedPlan = "plan" in p && p.plan !== null && !p.plan.ok;
  const readable = "plan" in p && p.plan !== null && p.plan.ok && (p.k === "plan" || p.k === "requote" || p.k === "rejected");
  const canApprove = !ctx.practice && readable && !failedPlan;
  const title = moveTitle(ctx, sample);
  const finished = p.k === "done" || p.k === "partial" || p.k === "failed" || p.k === "timeout";
  return (
    <Dialog title={title} onClose={busy ? undefined : onClose} inline={inline}>
      {ctx.practice ? <p className="practice">{practiceLine(pasted)}</p> : null}
      <MoveRates holding={ctx.holding} to={ctx.to} />
      <div className="dlg-body">
        <MoveBody phase={p} ctx={ctx} onAmount={onAmount} amountDraft={amountDraft} />
      </div>
      {canApprove && p.k === "plan" ? (
        <p className="ux-dlg-note">
          Nothing moves until you approve in your wallet.
        </p>
      ) : null}
      <div className="dlg-actions">
        {canApprove ? (
          <Button kind="primary" onClick={onApprove}>
            {p.k === "requote" ? "Approve the new amount" : "Approve in wallet"}
          </Button>
        ) : null}
        {onBack && !busy && !finished ? <Button onClick={onBack}>Back</Button> : null}
        {busy ? null : <Button onClick={onClose}>{finished || ctx.practice ? "Close" : "Cancel"}</Button>}
      </div>
    </Dialog>
  );
}
