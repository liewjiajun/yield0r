// What the header counter shows: the best rate now, or what the loaded wallet earns per year.
import type { Portfolio, YieldsResponse } from "@/lib/types";
import type { Load } from "@/lib/client/load";
import { clock } from "@/lib/client/format";

export interface OdoView {
  label: string;
  value: string | null;
  cells: number;
  tone: "rate" | "money";
  note: string;
}

export function bestRate(load: Load<YieldsResponse>): OdoView {
  const base = { label: "Best rate right now", cells: 6, tone: "rate" as const };
  if (load.state === "loading") return { ...base, value: null, note: "Fetching rates..." };
  if (load.state === "error") return { ...base, value: null, note: "Rates are unavailable right now." };
  // The headline never shows a place with a danger flag, the same rule the suggestions follow.
  const top = load.data.venues
    .filter((v) => v.actionable && !v.rateUnknown && !v.risk.some((f) => f.level === "danger"))
    .sort((a, b) => b.rate.apy - a.rate.apy)[0];
  if (!top) return { ...base, value: null, note: "No rates came back this time." };
  const cautions = top.risk.filter((f) => f.level === "caution").length;
  const warn = cautions === 0 ? "" : ` It carries ${cautions} ${cautions === 1 ? "caution" : "cautions"}: read them in the list below.`;
  return { ...base, value: `${top.rate.apy.toFixed(2)}%`, note: `${top.name}, ${top.rate.source}, at ${clock(top.rate.at)}.${warn}` };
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
      ? `At today's rates. With the best move for each coin: about $${Math.round(p.bestPerYearUsd ?? 0).toLocaleString("en-US")}.`
      : "At today's rates, where your coins sit now.",
  };
}
