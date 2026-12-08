// Number and time formatting for the interface. Plain English, en-GB, no long dashes.
import { usd } from "@/lib/math";

export { usd };

export function pct(n: number, digits = 2): string {
  return `${n.toFixed(digits)}%`;
}

export function points(n: number): string {
  // A gap between two yearly rates, shown as a percent ("0.57%") because readers know % better than points.
  return `${Math.abs(n).toFixed(2)}%`;
}

/** Compact dollars for pool sizes: $840K, $12.3M, $1.20B. */
export function usdShort(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "unknown";
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return usd(n);
}

export function usdOrUnknown(n: number | null): string {
  return n === null || !Number.isFinite(n) ? "unknown" : usd(n);
}

/** Whole coins from a decimal string, with separators and at most `max` decimals. */
export function coins(amount: string, max = 4): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return amount;
  const digits = n === 0 ? 0 : Math.abs(n) >= 1000 ? 2 : Math.abs(n) >= 1 ? Math.min(max, 4) : Math.min(max + 2, 6);
  return n.toLocaleString("en-GB", { maximumFractionDigits: digits });
}

export function shortAddress(a: string): string {
  return a.length > 12 ? `${a.slice(0, 4)}...${a.slice(-4)}` : a;
}

/** "just now", "4 minutes ago", "2 hours ago", or a date. */
export function ago(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "at an unknown time";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} ${m === 1 ? "minute" : "minutes"} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  return `on ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

export function clock(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "unknown time";
  return new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function sol(n: number): string {
  const a = Math.abs(n);
  const digits = a === 0 ? 0 : a < 0.001 ? 6 : 4;
  return `${n.toLocaleString("en-GB", { maximumFractionDigits: digits })} SOL`;
}

export const PROTOCOL_NAME: Record<string, string> = {
  wallet: "your wallet",
  "jupiter-lend": "Jupiter Lend",
  "kamino-lend": "Kamino Lend",
  lst: "your wallet, staking",
  watch: "elsewhere",
};

/** Whole dollars for rough yearly figures: "$52", "$1,250". "unknown" when there is no number. */
export function usdWhole(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "unknown";
  return `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
}
