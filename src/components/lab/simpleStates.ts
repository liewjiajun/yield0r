// /lab states for the round that made each screen do one job: "Move what?", "Move here" with no wallet,
// and a wallet whose gains round to under $1 with tiny holdings left out. Typed sample data only.
import type { Portfolio } from "@/lib/types";
import type { Load } from "@/lib/client/load";
import type { LabState } from "./labStates";
import { MOCK_VENUES, MOCK_YIELDS } from "@/lib/client/mock";
import { MOCK_PORTFOLIO } from "@/lib/client/mock-wallet";
import { MOCK_LP_HOLDING, MOCK_POOL, MOCK_POOLS } from "@/lib/client/mock-lp";
import { NO_WALLET_HINT } from "@/components/wallet/view";

const ok = <T,>(data: T): Load<T> => ({ state: "ok", data });
const jupUsdc = MOCK_VENUES[0];

// The same three holdings, each gain under $1 a year, and two holdings too small to show.
const small: Portfolio = {
  ...MOCK_PORTFOLIO,
  suggestions: MOCK_PORTFOLIO.suggestions.map((s) => ({ ...s, extraPerYearUsd: 0.4 })),
  warnings: ["2 holdings worth under $1 are not shown.", "SOL price is missing from CoinGecko, so its value is not counted."],
};

const base = { yields: ok(MOCK_YIELDS), wallet: ok(MOCK_PORTFOLIO) as Load<Portfolio>, pools: MOCK_POOLS };

export const SIMPLE_STATES: LabState[] = [
  { id: "move-what", label: "Maxx what? (to Jupiter Lend USDC)", ...base, moveWhat: { kind: "venue", venue: jupUsdc } },
  { id: "move-what-pool", label: "Maxx what? (to a pool)", ...base, moveWhat: { kind: "pool", pool: MOCK_POOL } },
  { id: "move-what-none", label: "Maxx what? (nothing can go there)", ...base, wallet: ok({ ...MOCK_PORTFOLIO, holdings: [MOCK_LP_HOLDING], suggestions: [] }), moveWhat: { kind: "pool", pool: MOCK_POOL } },
  { id: "move-here-nowallet", label: "Maxx here with no wallet", yields: ok(MOCK_YIELDS), wallet: null, hint: NO_WALLET_HINT },
  { id: "holdings-small", label: "Holdings: gains under $1, tiny holdings", ...base, wallet: ok(small) },
];
