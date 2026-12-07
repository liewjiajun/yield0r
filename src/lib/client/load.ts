// A fetch result as the interface sees it: loading, failed with a plain sentence, or loaded.
import type { Family, Venue } from "@/lib/types";

export type Load<T> = { state: "loading" } | { state: "error"; error: string } | { state: "ok"; data: T };

export const loading = { state: "loading" } as const;

/** GET or POST JSON. Any failure becomes a plain sentence, never a stack trace. */
export async function getJson<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("The yield0r server did not answer. Check your connection and try again.");
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    throw new Error(`The yield0r server sent an answer that could not be read (status ${res.status}).`);
  }
  if (!res.ok) {
    const msg = (data as { error?: unknown })?.error;
    throw new Error(typeof msg === "string" && msg ? msg : `The yield0r server answered with status ${res.status}.`);
  }
  return data as T;
}

export const FAMILY_TABS: { family: Family; label: string }[] = [
  { family: "USD", label: "Stables" },
  { family: "SOL", label: "SOL" },
  { family: "OTHER", label: "Other" },
];

/** Highest rate first. A venue whose rate could not be measured goes last. */
export function byRate(a: Venue, b: Venue): number {
  return Number(a.rateUnknown ?? false) - Number(b.rateUnknown ?? false) || b.rate.apy - a.rate.apy;
}

/** A venue counts as NEW when its rate rose by at least a quarter of a point in a day. */
export function isNew(v: Venue): boolean {
  return v.apyChange1d !== null && v.apyChange1d >= 0.25;
}
