// Runs one approved move: fresh plan, one wallet approval, then each transaction in order.
import { VersionedTransaction } from "@solana/web3.js";
import type { MovePlan, MoveRequest, SendResponse, StatusResponse } from "@/lib/types";
import { getJson } from "./load";
import { b64ToBytes, bytesToB64, minDropped, type MovePhase } from "./move";

type SignAll = (txs: VersionedTransaction[]) => Promise<VersionedTransaction[]>;

const POLL_MS = 2000;
const POLL_LIMIT = 45; // 90 seconds

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function postPlan(req: MoveRequest, signal?: AbortSignal): Promise<MovePlan> {
  return getJson<MovePlan>("/api/move/plan", req, signal);
}

function isRejection(e: unknown): boolean {
  const err = e as { name?: string; message?: string };
  const text = `${err?.name ?? ""} ${err?.message ?? ""}`.toLowerCase();
  return text.includes("reject") || text.includes("denied") || text.includes("cancel") || text.includes("declined");
}

async function waitFor(sig: string, lastValid: number): Promise<StatusResponse> {
  for (let n = 0; n < POLL_LIMIT; n++) {
    await sleep(POLL_MS);
    try {
      const q = `/api/move/status?signature=${encodeURIComponent(sig)}&lastValidBlockHeight=${lastValid}`;
      const s = await getJson<StatusResponse>(q);
      if (s.status !== "pending") return s;
    } catch {
      // One missed status check is not a failure. Keep asking until the time runs out.
    }
  }
  return { status: "failed", error: "It did not confirm within 90 seconds. Look it up on Solscan before trying again." };
}

export async function runMove(req: MoveRequest, shown: MovePlan, sign: SignAll, set: (p: MovePhase) => void, signal?: AbortSignal) {
  set({ k: "refresh", plan: shown });
  let plan: MovePlan;
  try {
    plan = await postPlan(req, signal);
  } catch (e) {
    set({ k: "failed", plan: shown, sigs: [], error: `A fresh plan could not be made. ${(e as Error).message} Nothing moved.` });
    return;
  }
  if (!plan.ok) {
    set({ k: "failed", plan: null, sigs: [], error: `${plan.error ?? "The fresh plan failed its test run."} Nothing moved.` });
    return;
  }
  if (minDropped(shown.outAmountMin, plan.outAmountMin)) {
    set({ k: "requote", plan, shownMin: shown.outAmountMin });
    return;
  }

  set({ k: "wallet", plan });
  let signed: VersionedTransaction[];
  try {
    const txs = plan.transactions.map((t) => VersionedTransaction.deserialize(b64ToBytes(t)));
    signed = await sign(txs);
  } catch (e) {
    if (isRejection(e)) set({ k: "rejected", plan });
    else set({ k: "failed", plan, sigs: [], error: `The wallet could not sign. ${(e as Error).message ?? ""} Nothing moved.` });
    return;
  }

  const sigs: string[] = [];
  for (let i = 0; i < signed.length; i++) {
    set({ k: "sending", plan, i, landed: i, sigs: [...sigs] });
    let sent: SendResponse;
    try {
      sent = await getJson<SendResponse>("/api/move/send", { transaction: bytesToB64(signed[i].serialize()) });
    } catch (e) {
      sent = { ok: false, error: (e as Error).message };
    }
    const status: StatusResponse =
      sent.ok && sent.signature ? await waitFor(sent.signature, plan.lastValidBlockHeight) : { status: "failed", error: sent.error };
    if (sent.signature) sigs.push(sent.signature);
    if (status.status !== "confirmed") {
      const why = status.error ?? "Solana did not accept it.";
      if (i === 0) set({ k: "failed", plan, sigs, error: `The move did not land. ${why} Nothing moved.` });
      else set({ k: "partial", plan, sigs: sigs.slice(0, i), error: why });
      return;
    }
    set({ k: "sending", plan, i, landed: i + 1, sigs: [...sigs] });
  }
  set({ k: "done", plan, sigs });
}
