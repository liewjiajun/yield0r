"use client";

import { useCallback, useEffect, useState } from "react";
import type { Portfolio, YieldsResponse } from "@/lib/types";
import { getJson, loading, type Load } from "./load";

const REFRESH_MS = 5 * 60 * 1000;

/** Live rates. Fetched after load, refreshed every five minutes; slow measurements arrive later. */
export function useYields() {
  const [load, setLoad] = useState<Load<YieldsResponse>>(loading);
  const [n, setN] = useState(0);
  const retry = useCallback(() => {
    setLoad(loading);
    setN((x) => x + 1);
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    const run = () =>
      getJson<YieldsResponse>("/api/yields", undefined, ac.signal)
        .then((data) => setLoad({ state: "ok", data }))
        .catch((e: Error) => {
          if (e.name === "AbortError") return;
          setLoad((old) => (old.state === "ok" ? old : { state: "error", error: e.message }));
        });
    run();
    const t = setInterval(run, REFRESH_MS);
    return () => {
      ac.abort();
      clearInterval(t);
    };
  }, [n]);

  return { load, retry };
}

/** One wallet's holdings. Null until there is an address. */
export function usePortfolio(address: string | null) {
  const [load, setLoad] = useState<Load<Portfolio> | null>(null);
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    if (!address) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoad(null);
      return;
    }
    const ac = new AbortController();
    setLoad(loading);
    getJson<Portfolio>(`/api/portfolio?address=${encodeURIComponent(address)}`, undefined, ac.signal)
      .then((data) => setLoad({ state: "ok", data }))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setLoad({ state: "error", error: e.message });
      });
    return () => ac.abort();
  }, [address, n]);

  return { load, reload };
}
