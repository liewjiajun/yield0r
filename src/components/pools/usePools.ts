"use client";

import { useCallback, useEffect, useState } from "react";
import type { LpResponse } from "@/lib/lp-types";
import { getJson, loading, type Load } from "@/lib/client/load";
import { readResponse } from "./view";

/**
 * The pool list, fetched once when the page opens. There is no timer: the list is read again only
 * when the reader presses "Check again", so the page never polls the data sources.
 */
export function usePools() {
  const [load, setLoad] = useState<Load<LpResponse>>(loading);
  const [n, setN] = useState(0);
  const retry = useCallback(() => {
    setLoad(loading);
    setN((x) => x + 1);
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    getJson<unknown>("/api/lps", undefined, ac.signal)
      .then((data) => {
        const r = readResponse(data);
        setLoad(r.ok ? { state: "ok", data: r.data } : { state: "error", error: r.error });
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setLoad({ state: "error", error: e.message });
      });
    return () => ac.abort();
  }, [n]);

  return { load, retry };
}
