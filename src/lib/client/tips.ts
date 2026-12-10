// Every tooltip sentence on the site, written once. Components import from here and never repeat a sentence.

export const TIP = {
  rate: "The yearly rate if today's rate stayed the same. It changes every day.",
  size: "How much money is in this place now.",
  notMeasured: "yield0r could not measure this rate from CoinGecko price history, so it shows no number instead of a guess.",
  notReported: "The source did not give this figure.",
  compareOnly: "yield0r shows this rate but cannot maxx your coins here yet.",
  canMove: "Press Maxx here on the row, or Other places on a holding in Your wallet. yield0r builds the plan; you approve it in your wallet.",
  bestRate: "The highest rate yield0r can maxx you into right now.",
  practice: "A pasted address is read only. You see the full plan with real numbers, but nothing can be signed.",
  getAbout: "The amount expected at current prices. The exact amount is set when the maxx lands.",
  cost: "The network fee plus any loss on the swap, in dollars. yield0r adds no fee.",
  atLeast: "The least you can receive. If the swap would give less, the maxx cancels itself.",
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
