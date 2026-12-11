// What the header counter shows: the best rate now, or what the loaded wallet earns per year.
import type { Portfolio, Venue, YieldsResponse } from "@/lib/types";
import type { Load } from "@/lib/client/load";
import { TIP } from "@/lib/client/tips";
import { hasDanger } from "@/components/rates/view";

export interface OdoView {
  label: string;
  value: string | null;
  cells: number;
  tone: "rate" | "money";
  note: string;
  /** What the label means, as a tooltip. */
  tip?: string;
  /** The place behind the best rate: its logo and a "Maxx here" button sit under the digits. */
  top?: Venue;
}

export function bestRate(load: Load<YieldsResponse>): OdoView {
  const base = { label: "Best rate right now", cells: 6, tone: "rate" as const, tip: TIP.bestRate };
  if (load.state === "loading") return { ...base, value: null, note: "Fetching rates..." };
  if (load.state === "error") return { ...base, value: null, note: "Rates are unavailable right now." };
  // The headline never shows a place with a danger flag, the same rule the suggestions follow.
  const top = load.data.venues
    .filter((v) => v.actionable && !v.rateUnknown && !hasDanger(v))
    .sort((a, b) => b.rate.apy - a.rate.apy)[0];
  if (!top) return { ...base, value: null, note: "No rates came back this time." };
  return { ...base, value: `${top.rate.apy.toFixed(2)}%`, note: top.name, top };
}

export function yearlyEarning(p: Portfolio): OdoView {
  const base = { label: "Your wallet earns per year", cells: 7, tone: "money" as const };
  if (p.earningPerYearUsd === null) return { ...base, value: null, note: "Some prices are missing, so this cannot be added up." };
  const v = Math.round(p.earningPerYearUsd);
  const better = p.bestPerYearUsd !== null && p.bestPerYearUsd > p.earningPerYearUsd;
  return {
    ...base,
    value: `$${v.toLocaleString("en-US")}`,
    note: better
      ? `At today's rates. With the best maxx for each coin: about $${Math.round(p.bestPerYearUsd ?? 0).toLocaleString("en-US")}.`
      : "At today's rates, where your coins sit now.",
  };
}
