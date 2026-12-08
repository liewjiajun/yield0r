// Runs one approved move: fresh plan, one wallet approval, then each transaction in order.
import { VersionedTransaction } from "@solana/web3.js";
import type { MovePlan, MoveRequest, SendResponse, StatusResponse } from "@/lib/types";
import { getJson } from "./load";
import { b64ToBytes, bytesToB64, minDropped, type MovePhase } from "./move";

type SignAll = (txs: VersionedTransaction[]) => Promise<VersionedTransaction[]>;

const POLL_MS = 2000;
const POLL_LIMIT = 45; // 90 seconds

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function postPlan(req: MoveRequest, signal?: AbortSignal): Promise<MovePlan> {
  return getJson<MovePlan>("/api/move/plan", req, signal);
}

function isRejection(e: unknown): boolean {
  const err = e as { name?: string; message?: string };
  const text = `${err?.name ?? ""} ${err?.message ?? ""}`.toLowerCase();
  return text.includes("reject") || text.includes("denied") || text.includes("cancel") || text.includes("declined");
}

/** What the wait for one transaction ended in. "timeout" means yield0r stopped asking, not that it failed. */
type Waited = StatusResponse | { status: "timeout" };

export interface RunDeps {
  sleep: (ms: number) => Promise<void>;
  post: <T>(url: string, body?: unknown, signal?: AbortSignal) => Promise<T>;
  /** Serialises a signed transaction to base64. */
  encode: (tx: VersionedTransaction) => string;
  decode: (b64: string) => VersionedTransaction;
}

const LIVE: RunDeps = {
  sleep,
  post: (url, body, signal) => getJson(url, body, signal),
  encode: (tx) => bytesToB64(tx.serialize()),
  decode: (t) => VersionedTransaction.deserialize(b64ToBytes(t)),
};

async function waitFor(sig: string, lastValid: number, d: RunDeps): Promise<Waited> {
  for (let n = 0; n < POLL_LIMIT; n++) {
    await d.sleep(POLL_MS);
    try {
      const q = `/api/move/status?signature=${encodeURIComponent(sig)}&lastValidBlockHeight=${lastValid}`;
      const s = await d.post<StatusResponse>(q);
      if (s.status !== "pending") return s;
    } catch {
      // One missed status check is not a failure. Keep asking until the time runs out.
    }
  }
  return { status: "timeout" };
}

export async function runMove(
  req: MoveRequest, shown: MovePlan, sign: SignAll, set: (p: MovePhase) => void, signal?: AbortSignal, deps: RunDeps = LIVE,
) {
  const d = deps;
  set({ k: "refresh", plan: shown });
  let plan: MovePlan;
  try {
    plan = await d.post<MovePlan>("/api/move/plan", req, signal);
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
    const txs = plan.transactions.map((t) => d.decode(t));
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
      sent = await d.post<SendResponse>("/api/move/send", { transaction: d.encode(signed[i]) });
    } catch (e) {
      sent = { ok: false, error: (e as Error).message };
    }
    const status: Waited =
      sent.ok && sent.signature ? await waitFor(sent.signature, plan.lastValidBlockHeight, d) : { status: "failed", error: sent.error };
    if (sent.signature) sigs.push(sent.signature);
    if (status.status === "timeout") {
      set({ k: "timeout", plan, sigs: [...sigs], landed: i });
      return;
    }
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
