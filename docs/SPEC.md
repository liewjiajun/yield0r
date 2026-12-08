# yield0r spec (v0.1)

Solana yield finder. It reads a wallet, shows what each coin earns now, shows where the same kind
of coin would earn more, and moves it there with one wallet approval. Every rate shows its risk.

Built for Long Tail (CoinGecko API x Superteam), Trading & Financial Markets track. Build window
1 to 15 Dec 2026. Judges ask: is it useful next week, does CoinGecko data drive it, does it run
from the README, does it really use Solana, is the demo clear. Track lens: **are the numbers
right, and is the risk handled?**

## Rules for everyone working in this repo

1. **Never invent a number, an address or an API fact.** Addresses come from `src/lib/registry.json`
   or a live API response. If something cannot be fetched, the product says so in plain words.
2. **Every number carries its source and time.** A rate with no source is a bug.
3. **yield0r never holds money and never asks for keys.** The user's wallet signs. The server
   only builds unsigned transactions and relays signed ones.
4. **No fee of our own.** No platform fee, no referral fee, no extra instruction.
5. No long dashes (U+2013, U+2014) and no hyphen used as punctuation, in code comments, copy or docs.
6. British English in copy. Plain words: a reader who has never used DeFi should follow a money line.
7. No new npm packages. Everything needed is installed. Node is v24.22.1.
8. Tests are fixed at the cause, never weakened.
9. The contract files are `src/lib/types.ts`, `src/lib/math.ts`, `src/lib/sprites.json`,
   `src/lib/registry.json`, `src/lib/server/rpc.ts` and the signature in `src/lib/server/prices.ts`.
   Do not change them. If one is wrong, say so in your report.

## What CoinGecko data does here (this is the judged part)

| Job | Data | Endpoint |
|---|---|---|
| Value every holding in USD | spot prices. A CoinGecko price last updated over 6 hours ago is not used | `simple/price?ids=` (CoinGecko), fallback GeckoTerminal `simple/networks/solana/token_price/{mints}` |
| **Measure** staking yield instead of trusting an advertised one | 30 days of hourly prices for the staking coin and for SOL; divide them, take each day's median, fit the growth. Used only when r2 is 0.90 or more and the result is between 4% and 11% a year | `coins/{id}/market_chart?vs_currency=usd&days=30` |
| Stablecoin risk | lowest price in 30 days | same chart endpoint |
| Staking coin risk | deepest fall of the coin against SOL in 30 days | same series |
| Exit risk | USD sitting in the coin's real trading pools | GeckoTerminal `networks/solana/tokens/{mint}/pools` |
| Issuer risk | whether the issuer can freeze the coin, how concentrated holders are | GeckoTerminal `networks/solana/tokens/{mint}/info` |
| Cost of a move in USD | value in minus value out at market price | spot prices |
| More staking coins | every coin in CoinGecko's "Liquid Staked SOL" category with a market cap of at least $5M that the registry lacks, appended by `tools/add-cg-lsts.py` | `coins/markets?vs_currency=usd&category=liquid-staked-sol&per_page=250`, mint from `coins/list?include_platform=true` (`platforms.solana`), decimals and symbol from GeckoTerminal `networks/solana/tokens/{mint}/info` |
| Value of the wallet's other coins | `value_usd` summed over balances whose mint is not in the registry and is not SOL; null values skipped. Pro key only, at most 3 s, `otherUsd: null` otherwise. Never changes the total, holdings or suggestions | `onchain/wallets/{address}/balances?networks=solana` (Pro) |

| Liquidity pools in All rates and on `/pools` | pair, liquidity, volume | GeckoTerminal `networks/solana/tokens/{mint}/pools?page=` |

GeckoTerminal is CoinGecko's on-chain data. Without a key the public GeckoTerminal API is used.
With `COINGECKO_API_KEY` set, the same calls go to the CoinGecko API (`/onchain/...`): Pro keys use
`https://pro-api.coingecko.com/api/v3/onchain` with `x-cg-pro-api-key`, demo keys the public host
with `x-cg-demo-api-key`. The key never reaches the browser.

Credit: "Data by CoinGecko API" (link `https://www.coingecko.com/en/api`) as text directly under
Top yields, All rates, Your wallet (when holdings show) and each pools table, in every load state.
Pool tables add "Pool data by GeckoTerminal". The footer always lists the CoinGecko credit first.

## Sources checked live on 3 Dec 2026 (samples saved in `test/fixtures/`)

**DefiLlama** `GET https://yields.llama.fi/pools` (10.9 MB, cache hard). Solana has 4,371 pools.
Fields: `apy apyBase apyReward apyMean30d apyPct1D apyPct7D chain exposure ilRisk pool poolMeta
project stablecoin symbol tvlUsd underlyingTokens`. Fixture: `llama-solana-slim.json` (466 pools).

**CoinGecko, no key** `https://api.coingecko.com/api/v3`
- `simple/price?ids=a,b,c&vs_currencies=usd&include_24hr_change=true`: many ids per call. Works.
- `simple/token_price/solana?contract_addresses=`: **one address per call** without a key.
- `coins/{id}/market_chart?vs_currency=usd&days=30`: 721 hourly points. With `&interval=daily`: 31.
- `coins/solana/contract/{mint}/market_chart`: works for JitoSOL, 404 for receipt coins (jlUSDC).
- `/onchain/...`: 401 without a key.
- Public rate limit is low and shared by IP. Space calls 2.5 s apart and cache.
- Key headers and the pro base URL are NOT verified. Read https://docs.coingecko.com before coding them.

**GeckoTerminal, no key** `https://api.geckoterminal.com/api/v2`
- `simple/networks/solana/token_price/{mint,mint,...}`: many per call. Works.
- `networks/solana/tokens/{mint}/info`: `coingecko_coin_id decimals freeze_authority mint_authority
  gt_score holders{count, distribution_percentage{top_10}} is_honeypot`.
- `networks/solana/tokens/{mint}/pools`: `reserve_in_usd volume_usd{h24} pool_created_at name`.
  **Trap:** SOL's top pool by reserve was a fake "MONERO / SOL" pool created the day before,
  claiming $2.3 billion. Count a pool only when both of its coins are in our registry and it is
  older than 7 days.
- Limit about 30 calls a minute.

**Jupiter** `https://lite-api.jup.ag`
- `GET lend/v1/earn/tokens`: 8 vaults (USDC, SOL, USDT, USDS, USDG, EURC, JupUSD, USDGO).
  `totalRate supplyRate rewardsRate` are integers in hundredths of a percent (389 = 3.89%).
  DefiLlama showed 3.96644% for the same vault in the same minute, which equals 3.89% compounded
  daily (`aprToApy`). So DefiLlama treats the number as a simple yearly rate. Jupiter's API reference
  does not say which it is. Checked on 3 Dec at 06:03 SGT: for all 8 vaults the APY shown on
  jup.ag/lend/earn equalled the API number compounded daily, to two decimals (USDGO 898 and 9.39%,
  USDC 388 and 3.96%). yield0r compounds it daily and says so in the rate's `source`.
- `GET lend/v1/earn/positions?users={wallet}`: one row per vault with `shares underlyingAssets
  underlyingBalance`, zeros when empty.
- `POST lend/v1/earn/deposit-instructions` and `.../withdraw-instructions` with
  `{asset, amount, signer}`. **`amount` is in the smallest unit** ("1000000" = 1 USDC). Returns
  `{instructions:[{programId, accounts:[{pubkey,isSigner,isWritable}], data}]}`, data is base64.
  One instruction each. Redeem by shares and SOL wrapping are NOT verified.
- `GET swap/v1/quote?inputMint&outputMint&amount&slippageBps`: `outAmount otherAmountThreshold
  priceImpactPct routePlan[].swapInfo.label`.
- `POST swap/v1/swap-instructions {userPublicKey, quoteResponse}`: `computeBudgetInstructions
  setupInstructions swapInstruction cleanupInstruction otherInstructions addressLookupTableAddresses`.
- `GET tokens/v2/tag?query=lst`: 162 staking coins with `id symbol decimals liquidity holderCount isVerified`.

**Kamino** `https://api.kamino.finance`
- `GET v2/kamino-market`: markets. Primary is `7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF`.
- `GET kamino-market/{market}/reserves/metrics`: 58 reserves. `supplyApy` is a fraction
  (0.041786 = 4.18%, matches DefiLlama's 4.1806 for the same reserve). `totalSupplyUsd`.
- `GET kamino-market/{market}/users/{wallet}/obligations`: `[]` when empty. Shape with deposits NOT verified.
- `POST ktx/klend/deposit-instructions {wallet, market, reserve, amount}`. **`amount` is in whole
  coins** ("1" = 1 USDC). First deposit returns 9 instructions (it opens the user's account) and
  `lutsByAddress`. Instructions are `{programAddress, accounts:[{address, role}], data}` with roles
  like `WRITABLE_SIGNER`, `WRITABLE`.
- `POST ktx/klend/withdraw-instructions`: 400 `KLEND_OBLIGATION_NOT_FOUND` when the wallet has none.
- API reference: `https://api.kamino.finance/openapi/json` (610 KB) and `/documentation/json`.

**Solana RPC** default `https://api.mainnet-beta.solana.com` (env `SOLANA_RPC_URL`). The public
endpoint answers 429 quickly on heavy calls. Use `withBackoff` from `src/lib/server/rpc.ts`.

## Venues (what the board lists)

Built from `registry.json`: 25 coins on 3 Dec, generated from live data by `tools/gen-registry.py`,
then 9 staking coins appended on 8 Dec by `tools/add-cg-lsts.py` from CoinGecko's "Liquid Staked SOL"
category (`coins/markets?category=liquid-staked-sol`, market cap at least $5M, not already listed;
`seenIn: ["coingecko:liquid-staked-sol"]`). The tool only appends: the first 25 entries are pinned by
a content hash in `test/data-cg-lsts.test.ts`.

| Kind | Which | Rate | Can yield0r move you there |
|---|---|---|---|
| Jupiter Lend | all 8 Earn vaults | Jupiter's rate, compounded; reward part split out | yes |
| Kamino Lend | main market reserves with at least $5M supplied and a rate above 0 | Kamino's `supplyApy` | yes |
| Liquid staking | staking coins in the registry (`isLst`), including those from the CoinGecko category | **measured** from CoinGecko history. When the measurement is missing or not trusted the venue is marked `rateUnknown`: shown as "Not measured", ranked last, never suggested | yes, by swapping SOL for the coin. A coin that came in only through the CoinGecko category is movable only when the pool depth yield0r counts for it (the `thin-exit` figure) is known and at least $1M; otherwise compare only (`stakingActionable` in `risk.ts`) |
| Watch only | up to 15 other Solana single-coin pools on DefiLlama with at least $10M. A DefiLlama staking row for a coin the board measures itself (matched by `llamaStaking`) is dropped, so no coin is listed twice. A pool DefiLlama lists twice (same coin, rate within 0.01 points, size within 1%) is shown once | DefiLlama | no, link out |
| Liquidity pool | pools from `/api/lps`, appended to All rates when they arrive | fee yield: 7 day fees / liquidity x 365/7 x 100 when Orca (`stats.7d.fees`) or Raydium (`week.volumeFee`) report it and it fits volume at the fee rate; else 24 hour fees x 365. Null, shown "Not reported", when either input is missing or liquidity is 0 or less | no, compare only: never in Top yields, suggestions or wallet totals |

All rates shows every row in one list, highest rate first, unknown rates last. Filters: category
(Lending, Liquid staking, Liquidity pool, Other), asset type (Stables, SOL, Other), asset (a pool
matches either coin), protocol, search over coin, venue and pair, and sort (rate, size, 30 day
average). Category: Jupiter Lend and Kamino Lend are Lending; staking coins are Liquid staking; a
compare only row naming a lending market is Lending, one that takes plain SOL otherwise is Liquid
staking, anything else is Other. The first 15 rows show, then "Show all N".

Family rule: a suggestion never changes what the user is exposed to. SOL family moves among SOL
and staking coins. USD family moves among stablecoins, and when the coin itself changes (USDC to
USDS) the suggestion and the plan say so, because the issuer changes. OTHER moves only to a venue
for the very same coin.

## Risk flags (each is one sentence with its number and its source)

| Code | Fires when | Level |
|---|---|---|
| `reward-share` | rewards are over 30% of the rate | caution |
| `rate-above-mean` | today's rate is over 1.5 times the 30 day mean and at least 1 point above it | caution |
| `small-pool` | under $5M deposited; under $1M | caution; danger |
| `peg-low` | stablecoin's lowest price in 30 days: always shown; under $0.995; under $0.98 | info; caution; danger |
| `lst-dip` | deepest fall against SOL in 30 days: always shown; over 0.5%; over 2% | info; caution; danger |
| `thin-exit` | USD in the pools yield0r counts for the coin (over a week old, both coins in the registry, among the first 20 GeckoTerminal lists): always shown for staking coins; under $1M | info; caution |
| `can-freeze` | the issuer holds a freeze key | info |
| `not-checked` | a check could not run because its data was missing | info |

Thresholds are ours and are stated in the README as such.

## API (all under `src/app/api`, all `GET`/`POST` JSON, shapes in `src/lib/types.ts`)

- `GET /api/yields` -> `YieldsResponse`. Never waits more than 8 s: slow measurements arrive on a
  later call and the venue carries `not-checked` and `rateUnknown` until then.
- `GET /api/portfolio?address=` -> `Portfolio`. 400 with `{error}` for a bad address.
- `POST /api/move/plan` body `MoveRequest` -> `MovePlan` (200 even when `ok` is false).
- `POST /api/move/send` body `SendRequest` -> `SendResponse`. Relays only a transaction with one signer
  and at least one Jupiter Lend, Jupiter swap or Kamino Lend instruction.
- `GET /api/move/status?signature=&lastValidBlockHeight=` -> `StatusResponse`.

## Liquidity pool comparison

The separate pool view is for research. It must not create a wallet suggestion, sign a transaction or count pool income in portfolio earnings. Use the registered mint addresses, not token names. Keep data source and observation time visible. A pool trading fee is not a personal return. Missing fee income, incentives and historical returns are unknown, not zero.

For an identified full range constant product pool, the price effect model compares an initial equal value of each coin with holding the same quantities. For relative price change r, the percentage difference is 100 times (2 sqrt(r) / (1 + r) minus 1). Use observed time matched CoinGecko prices near the two ends of a 30 day period. Exclude fees and incentives. Do not apply this formula to stable curves, concentrated positions, pools younger than the period or unspecified pool designs. A net return requires more data than price history.

## A move

1. Leave the source: Jupiter Lend withdraw, Kamino withdraw, or nothing (wallet, staking coin).
2. Swap through Jupiter if the coin changes.
3. Enter the destination: Jupiter Lend deposit, Kamino deposit, or nothing (staking coin, wallet).

- One transaction when it fits (1,232 bytes). Otherwise two: [leave + swap] then [enter]. The
  wallet is asked once (`signAllTransactions`) and they are sent in order, each after the one
  before is confirmed. If the second fails the money is in the user's wallet as the destination
  coin, and the screen says exactly that.
- After a swap the deposit uses the guaranteed minimum. Any surplus stays in the wallet as change.
- Moving native SOL with "max" leaves 0.02 SOL for fees.
- Every plan is simulated on mainnet before the user sees it. A plan that fails simulation is
  shown as failed with the reason. It is never offered for signing.
- Top level instructions must belong to an allowlist of programs. The wallet must be the only signer.
- The plan shows: steps, amount in, expected and minimum out, price impact, network fee, rent,
  swap loss in USD, and the payback time from `breakEven`.
- A pasted address (no wallet) gets the same plan and simulation, marked **practice run**. It cannot sign.

## Not in v0.1 (listed on the site in the under construction strip)

Borrowing and leveraged positions. Personal liquidity pool positions, deposits and withdrawals. Kamino vaults. Claiming rewards.
More protocols. Automatic rebalancing.
