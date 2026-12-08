import { Button } from "@/components/ui/Button";
import { pct } from "@/lib/client/format";
import type { MoveContext, MovePhase } from "@/lib/client/move";
import { Dialog } from "./Dialog";
import { MoveBody } from "./MoveBody";
import { MoveRates } from "./MoveRates";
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
}

/** Why a practice run cannot be signed, in one sentence. */
function practiceWhy(pasted: boolean): string {
  return pasted
    ? "This address was pasted, so nothing can be signed."
    : "The connected wallet cannot sign several transactions in one approval, which yield0r needs, so nothing can be signed.";
}

/** The move dialog: the plan, then one approval, then the progress. */
export function MoveDialog({ ctx, phase, onApprove, onClose, inline, sample, pasted = true }: Props) {
  const p = phase;
  const busy = p.k === "planning" || p.k === "refresh" || p.k === "wallet" || p.k === "sending";
  const failedPlan = "plan" in p && p.plan !== null && !p.plan.ok;
  const readable = "plan" in p && p.plan !== null && p.plan.ok && (p.k === "plan" || p.k === "requote" || p.k === "rejected");
  const canApprove = !ctx.practice && readable && !failedPlan;
  const verb = ctx.practice ? "Practice run: move" : "Move";
  const end = ctx.venue.protocol === "lst" ? ctx.venue.receipt : ctx.venue.deposit;
  const coin = end && end.symbol !== ctx.holding.token.symbol ? `${ctx.holding.token.symbol} to ${end.symbol}` : ctx.holding.token.symbol;
  const where = ctx.venue.protocol === "lst" ? `${ctx.venue.protocolName} staking` : ctx.venue.protocolName;
  const earning = !ctx.holding.rateUnknown && ctx.holding.currentApy > 0;
  const staked = ctx.holding.protocol === "lst" ? "staked " : "";
  const head = earning && end
    ? `${verb} your ${staked}${ctx.holding.token.symbol} (${pct(ctx.holding.currentApy)}) to ${end.symbol} (${pct(ctx.venue.rate.apy)})${ctx.venue.protocol === "lst" ? "" : ` on ${ctx.venue.protocolName}`}`
    : `${verb} ${coin} ${ctx.venue.protocol === "lst" ? "with" : "into"} ${where}`;
  const title = `${head}${sample ? " (sample)" : ""}`;
  const finished = p.k === "done" || p.k === "partial" || p.k === "failed";
  return (
    <Dialog title={title} onClose={busy ? undefined : onClose} inline={inline}>
      {ctx.practice ? (
        <p className="practice">
          Practice run. {practiceWhy(pasted)} The numbers are real and the plan was tested on Solana.
        </p>
      ) : null}
      <MoveRates holding={ctx.holding} venue={ctx.venue} />
      <div className="dlg-body">
        <MoveBody phase={p} ctx={ctx} />
      </div>
      {canApprove && p.k === "plan" ? (
        <p className="ux-dlg-note">
          Nothing has moved yet. Next, yield0r gets a fresh quote and your wallet asks you once. Your coins move only if you
          approve there.
        </p>
      ) : null}
      {ctx.practice && readable ? (
        <p className="ux-dlg-note ux-practice">
          This is where the practice run ends. To make this move, connect the wallet that holds these coins and open the
          plan again.
        </p>
      ) : null}
      <div className="dlg-actions">
        {canApprove ? (
          <Button kind="primary" onClick={onApprove}>
            {p.k === "requote" ? "Approve the new amount" : "Approve in wallet"}
          </Button>
        ) : null}
        {busy ? null : <Button onClick={onClose}>{finished || ctx.practice ? "Close" : "Cancel"}</Button>}
      </div>
    </Dialog>
  );
}
