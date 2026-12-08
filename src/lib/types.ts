// The shared contract between the data layer, the move engine and the interface.
// Every part of yield0r speaks these shapes. Add new files for new shapes; do not change this one
// without changing all three parts together.

/** Coins that follow the same price. Moves are only offered inside one family. */
export type Family = 'SOL' | 'USD' | 'OTHER';

/**
 * Where money can sit. 'wallet' means idle in the wallet. 'lst' is a liquid staking coin held in the wallet.
 * 'raydium-lp' is a share of a Raydium standard (full range) pool, held in the wallet as the pool's LP coin.
 */
export type Protocol = 'wallet' | 'jupiter-lend' | 'kamino-lend' | 'lst' | 'raydium-lp';

/** One of the two coins of a pool share, in whole coins. */
export interface LpSide { mint: string; symbol: string; amount: string }

export interface TokenInfo {
  mint: string;          // base58 address. Native SOL uses the wrapped SOL mint.
  symbol: string;
  name: string;
  decimals: number;
  family: Family;
  coingeckoId: string | null;
  icon?: string;         // remote image address, optional
}

export interface Rate {
  apy: number;                 // percent per year with compounding, e.g. 3.97
  baseApy: number;             // part paid by borrowers or by staking
  rewardApy: number;           // part paid as extra rewards, which can end
  apy30dMean: number | null;   // percent, null when unknown
  method: 'protocol' | 'measured';   // told to us by the protocol, or measured from price history
  source: string;              // shown to the user, e.g. "Jupiter Lend" or "CoinGecko price history, 30 days"
  at: string;                  // ISO time the number was fetched
}

export type RiskLevel = 'info' | 'caution' | 'danger';

export interface RiskFlag {
  code: string;          // 'reward-share' | 'rate-above-mean' | 'small-pool' | 'peg-low' | 'lst-dip' | 'thin-exit' | 'can-freeze' | 'not-checked'
  level: RiskLevel;
  text: string;          // one plain sentence with the number in it
  value: number | null;
  source: string;        // where the number came from
}

export interface Venue {
  id: string;                    // 'jupiter-lend:<asset mint>' | 'kamino-lend:<reserve>' | 'lst:<lst mint>' | 'watch:<defillama pool id>'
  protocol: Protocol | 'watch';  // 'watch' is listed for comparison only
  protocolName: string;          // "Jupiter Lend", "Kamino Lend", "Jito"
  name: string;                  // row label, e.g. "USDC on Jupiter Lend"
  deposit: TokenInfo;            // what goes in. For liquid staking this is SOL.
  receipt: TokenInfo | null;     // what you hold afterwards (jlUSDC, JitoSOL). null when there is no coin, as on Kamino.
  family: Family;
  rate: Rate;                    // the rate used for ranking
  rateUnknown?: boolean;         // true when rate.apy is a placeholder 0 because the rate could not be measured: show "not measured", never rank or suggest it
  measured: Rate | null;         // our own measurement from CoinGecko history, when one is possible
  apyChange1d: number | null;    // percentage points over the last 24 hours, null when unknown
  tvlUsd: number | null;
  actionable: boolean;           // true when yield0r can build both the deposit and the withdrawal
  url: string;                   // the protocol's own page for this venue
  kamino?: { market: string; reserve: string };
  risk: RiskFlag[];
}

export interface Attribution { label: string; url: string }

export interface YieldsResponse {
  at: string;
  venues: Venue[];
  warnings: string[];            // sources that failed, in plain words
  attribution: Attribution[];
}

export interface Holding {
  id: string;                    // 'wallet:<mint>' | 'jupiter-lend:<asset mint>' | 'kamino-lend:<reserve>' | 'lst:<lst mint>'
  protocol: Protocol;
  venueId: string | null;        // Venue.id when it sits in a venue we list
  token: TokenInfo;              // the coin you are exposed to (for 'lst' the staking coin itself)
  amount: string;                // decimal string in whole coins, e.g. "1250.5"
  amountRaw: string;             // integer string in the smallest unit
  priceUsd: number | null;
  usd: number | null;
  priceSource: string;           // "CoinGecko" or "GeckoTerminal"
  currentApy: number;            // percent, 0 when idle
  rateUnknown?: boolean;         // true when currentApy is a placeholder 0 because the rate is not known: left out of the earnings total
  earningPerYearUsd: number | null;
  /**
   * Set when the holding is a pool share ('raydium-lp'). token is then the pool's LP coin, currentApy is 0 with
   * rateUnknown true (pool shares stay out of the earnings totals), and feeAprPct is the pool's trading fee yield.
   */
  lp?: { pool: string; dex: string; a: LpSide; b: LpSide; feeAprPct: number | null };
}

export interface Suggestion {
  holdingId: string;
  venueId: string;
  apyGain: number;               // percentage points above the current rate
  extraPerYearUsd: number | null;
  sameAsset: boolean;            // true when no swap is needed
  note: string;                  // one plain sentence
}

export interface Portfolio {
  address: string;
  at: string;
  totalUsd: number | null;
  earningPerYearUsd: number | null;      // at today's rates, where things sit now
  bestPerYearUsd: number | null;         // if every holding took its top suggestion
  holdings: Holding[];
  suggestions: Suggestion[];             // best first within each holding
  otherTokens: number;                   // coins in the wallet that yield0r does not track yet
  otherUsd?: number | null;              // what those other coins are worth, from CoinGecko wallet balances. Missing or null when not known.
  warnings: string[];
}

/** One side of a move. The engine gets everything it needs here and does not call the data layer. */
export interface MoveLeg {
  protocol: Protocol;
  mint: string;                  // wallet, jupiter-lend, kamino-lend: the asset mint. lst: the staking coin's mint.
  decimals: number;
  symbol: string;
  kamino?: { market: string; reserve: string };
  pool?: string;                 // raydium-lp: the pool address. mint, decimals and symbol are then the pool's LP coin.
}

export interface MoveRequest {
  wallet: string;
  from: MoveLeg;
  to: MoveLeg;
  amount: string;                // whole coins of the 'from' asset, or "max"
  slippageBps?: number;          // default 50
  /** Out of a pool only: take both coins out to the wallet as they are, with no swap. 'to' is then the wallet leg of coin a. */
  exitBoth?: boolean;
}

export interface MoveStep {
  kind: 'withdraw' | 'swap' | 'deposit';
  label: string;                 // e.g. "Take 1,250 USDC out of Jupiter Lend"
  tx: number;                    // index into MovePlan.transactions
}

export interface MoveSimulation {
  ran: boolean;                  // false when it cannot be simulated yet (it depends on an earlier transaction)
  ok: boolean;
  unitsConsumed: number | null;
  solChange: number | null;      // change in the wallet's SOL according to the simulation, negative when it goes down
  error: string | null;          // plain sentence
  logsTail: string[];
}

export interface MovePlan {
  ok: boolean;
  error?: string;                // plain sentence when ok is false
  steps: MoveStep[];
  inAmount: string;
  inSymbol: string;
  outAmountExpected: string;     // whole coins that should land in the destination
  outAmountMin: string;          // the least the swap may give before it cancels itself
  outSymbol: string;
  swap: null | { priceImpactPct: number; slippageBps: number; route: string[] };
  costs: {
    networkFeeSol: number;       // base fee plus priority fee
    rentSol: number;             // SOL locked in new accounts, 0 when unknown
    swapLossUsd: number | null;  // value in minus value out at market prices
    totalUsd: number | null;
  };
  transactions: string[];        // base64, unsigned, version 0, in the order they must land. One to three.
  approvals: 1;                  // the wallet asks once, however many transactions there are
  simulation: MoveSimulation[];  // one entry for each transaction
  blockhash: string;
  lastValidBlockHeight: number;
  warnings: string[];
  /** What arrives, in USD at market prices. Missing or null when a price is not known. */
  outUsd?: number | null;
  /**
   * Set when a pool is one end of the move. Into a pool: the coins that go in (a swapped coin at its guaranteed
   * least), and outAmount* and outSymbol are the pool's LP coin. Out of a pool: the least of each coin that comes
   * back, and outAmount* and outSymbol repeat coin a.
   */
  lp?: { pool: string; a: LpSide; b: LpSide; shareUsd: number | null };
  /** Coins expected to stay in the wallet unused, beyond what the move was meant to leave there. */
  leftover?: { symbol: string; amount: string }[];
  /**
   * One entry per transaction, in order: where the money is once that transaction has landed and the next one
   * has not, in plain words that finish "Your money is ...", e.g. "in your wallet as USDC". Missing on old plans.
   */
  waitsAs?: string[];
}

export interface SendRequest { transaction: string }           // base64, signed
export interface SendResponse { ok: boolean; signature?: string; error?: string }
export interface StatusResponse { status: 'pending' | 'confirmed' | 'failed'; error?: string }

export type Verdict = 'worth-it' | 'slow' | 'not-worth-it' | 'unknown';

export interface BreakEven {
  costUsd: number | null;
  gainPerDayUsd: number | null;
  days: number | null;
  verdict: Verdict;
  text: string;                  // plain sentences for the user
}
