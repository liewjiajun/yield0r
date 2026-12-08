"use client";

import { useCallback, useRef, useState } from "react";
import type { VersionedTransaction } from "@solana/web3.js";
import type { Holding, Suggestion, Venue } from "@/lib/types";
import { buildRequest, type Destination, type MoveContext, type MovePhase } from "./move";
import { postPlan, runMove } from "./run";

type SignAll = (txs: VersionedTransaction[]) => Promise<VersionedTransaction[]>;

/**
 * The move dialog's state machine: pick a place (only from "Move somewhere else"), plan, approve, send,
 * finish. A move from a suggestion skips the pick and looks as it always has.
 */
export function useMove(wallet: string | null, practice: boolean, venues: Venue[], signAll: SignAll | undefined, onLanded: () => void) {
  const [ctx, setCtx] = useState<MoveContext | null>(null);
  const [picking, setPicking] = useState<Holding | null>(null);
  const [phase, setPhase] = useState<MovePhase>({ k: "planning" });
  /** A place that cannot take this holding, in one sentence, shown on "Where to?". */
  const [pickError, setPickError] = useState<string | null>(null);
  const ac = useRef<AbortController | null>(null);

  const start = useCallback(
    (holding: Holding, to: Destination, suggestion?: Suggestion) => {
      if (!wallet) return;
      const byId = new Map(venues.map((v) => [v.id, v]));
      ac.current?.abort();
      let request;
      try {
        request = buildRequest(wallet, holding, to, byId);
      } catch (e) {
        setPickError((e as Error).message);
        return;
      }
      setPickError(null);
      const c: MoveContext = { holding, to, suggestion, request, practice: practice || !signAll };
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

  /** From a suggestion: straight to the plan. */
  const open = useCallback((holding: Holding, suggestion: Suggestion, venue: Venue) => {
    setPicking(null);
    start(holding, { kind: "venue", venue }, suggestion);
  }, [start]);

  /** From "Move somewhere else": the "Where to?" step first. */
  const choose = useCallback((holding: Holding) => {
    ac.current?.abort();
    setCtx(null);
    setPickError(null);
    setPicking(holding);
  }, []);

  /** A place was picked: plan the move there, keeping the holding so Back returns to the list. */
  const pick = useCallback((to: Destination) => {
    if (picking) start(picking, to);
  }, [picking, start]);

  /** Back from the plan to "Where to?". */
  const back = useCallback(() => {
    ac.current?.abort();
    setCtx(null);
  }, []);

  const approve = useCallback(() => {
    if (!ctx || ctx.practice || !signAll) return;
    if (!("plan" in phase) || !phase.plan) return;
    const shown = phase.plan;
    const a = new AbortController();
    ac.current = a;
    runMove(ctx.request, shown, signAll, (p) => {
      if (a.signal.aborted) return;
      setPhase(p);
      if (p.k === "done" || p.k === "partial" || p.k === "timeout") onLanded();
    }, a.signal);
  }, [ctx, phase, signAll, onLanded]);

  const close = useCallback(() => {
    ac.current?.abort();
    setCtx(null);
    setPicking(null);
  }, []);

  return { ctx, picking, pickError, phase, open, choose, pick, back, approve, close };
}
