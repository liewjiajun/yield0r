// Every tooltip sentence on the site, written once. Components import from here and never repeat a sentence.
import type { RiskFlag, RiskLevel } from "@/lib/types";

export const TIP = {
  rate: "The yearly rate if today's rate stayed the same. It changes every day.",
  size: "How much money is in this place now.",
  notMeasured: "yield0r could not measure this rate from CoinGecko price history, so it shows no number instead of a guess.",
  notReported: "The source did not give this figure.",
  compareOnly: "yield0r shows this rate but cannot move your coins here yet.",
  canMove: "Press Move somewhere else on a holding in Your wallet and pick this pool. yield0r builds the plan; you approve it in your wallet.",
  bestRate: "The highest rate yield0r can move you into right now, leaving out places with a higher risk flag.",
  practice: "A pasted address is read only. You see the full plan with real numbers, but nothing can be signed.",
  getAbout: "The amount expected at current prices. The exact amount is set when the move lands.",
  cost: "The network fee plus any loss on the swap, in dollars. yield0r adds no fee.",
  atLeast: "The least you can receive. If the swap would give less, the move cancels itself.",
  priceImpact: "How much your own trade moves the price. Lower is better.",
  networkFee: "Paid to the Solana network.",
  deposit: "Solana locks a little SOL to open a slot for a new coin in your wallet. You get it back if you close the slot.",
  feeYield: "All trading fees the pool collected in the last 24 hours, as a yearly rate on its size. It moves a lot from day to day, the exchange can keep a part, and none of it is guaranteed.",
  liquidity: "The total value of both coins in the pool.",
  incentives: "Extra rewards the exchange pays on top of fees. They can end at any time.",
} as const;

/** Keyed by the rates category ids in src/components/rates/rows.ts. */
export const CATEGORY_TIP: Record<"lending" | "staking" | "lp" | "other", string> = {
  lending: "You lend your coin to borrowers and earn interest.",
  staking: "You hold a staking coin. It grows against SOL as staking rewards come in.",
  lp: "You put two coins in a trading pool and earn a share of the trading fees. Its value can fall behind just holding the two coins.",
  other: "The venue sets this rate. yield0r lists it for comparison.",
};

const ORDER: Record<RiskLevel, number> = { danger: 0, caution: 1, info: 2 };
const WORD: Partial<Record<RiskLevel, string>> = { caution: "Caution", danger: "Higher risk" };

export interface RiskTip {
  level: "caution" | "danger";
  word: string;
  text: string;
}

const sentence = (s: string) => {
  const t = s.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

/**
 * The word a row shows for its worst flag, and the tooltip that says what it is about: that row's own
 * worst sentence, plus a count of the rest. A note alone gets no word. Null when there is nothing to say.
 */
export function riskTip(flags: RiskFlag[]): RiskTip | null {
  if (flags.length === 0) return null;
  const sorted = [...flags].sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  const worst = sorted[0];
  const word = WORD[worst.level];
  if (!word) return null;
  const rest = sorted.length - 1;
  const more = rest > 0 ? ` Plus ${rest} more in Details.` : "";
  return { level: worst.level as "caution" | "danger", word, text: `${word}: ${sentence(worst.text)}${more}` };
}
