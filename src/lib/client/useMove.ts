"use client";

import { useCallback, useRef, useState } from "react";
import type { VersionedTransaction } from "@solana/web3.js";
import type { Holding, Suggestion, Venue } from "@/lib/types";
import { buildRequest, type MoveContext, type MovePhase } from "./move";
import { postPlan, runMove } from "./run";

type SignAll = (txs: VersionedTransaction[]) => Promise<VersionedTransaction[]>;

/** The move dialog's state machine: plan, approve, send, finish. */
export function useMove(wallet: string | null, practice: boolean, venues: Venue[], signAll: SignAll | undefined, onLanded: () => void) {
  const [ctx, setCtx] = useState<MoveContext | null>(null);
  const [phase, setPhase] = useState<MovePhase>({ k: "planning" });
  const ac = useRef<AbortController | null>(null);

  const open = useCallback(
    (holding: Holding, suggestion: Suggestion, venue: Venue) => {
      if (!wallet) return;
      const byId = new Map(venues.map((v) => [v.id, v]));
      const request = buildRequest(wallet, holding, venue, byId);
      const c: MoveContext = { holding, suggestion, venue, request, practice: practice || !signAll };
      ac.current?.abort();
      const a = new AbortController();
      ac.current = a;
      setCtx(c);
      setPhase({ k: "planning" });
      postPlan(request, a.signal)
        .then((plan) => {
          if (!a.signal.aborted) setPhase({ k: "plan", plan });
        })
        .catch((e: Error) => {
          if (e.name === "AbortError") return;
          setPhase({ k: "failed", plan: null, sigs: [], error: `The plan could not be made. ${e.message}` });
        });
    },
    [wallet, practice, venues, signAll],
  );

  const approve = useCallback(() => {
    if (!ctx || ctx.practice || !signAll) return;
    if (!("plan" in phase) || !phase.plan) return;
    const shown = phase.plan;
    const a = new AbortController();
    ac.current = a;
    runMove(ctx.request, shown, signAll, (p) => {
      if (a.signal.aborted) return;
      setPhase(p);
      if (p.k === "done" || p.k === "partial") onLanded();
    }, a.signal);
  }, [ctx, phase, signAll, onLanded]);

  const close = useCallback(() => {
    ac.current?.abort();
    setCtx(null);
  }, []);

  return { ctx, phase, open, approve, close };
}
