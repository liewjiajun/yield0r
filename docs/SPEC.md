# yield0r spec (v0.1)

Solana yield finder. It reads a wallet, shows what each coin earns now, shows where the same kind
of coin would earn more, and moves it there with one wallet approval. Every rate is checked for
risk on the server; the flags are not shown on screen, and a place with a danger flag is never offered.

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
| Value every holding in USD | spot prices. A CoinGecko price last updated over 6 hours ago is not used. Order: CoinGecko, then Jupiter, then GeckoTerminal (see "Price order" below) | `simple/price?ids=` (CoinGecko), fallback Jupiter `price/v3?ids={mints}`, then GeckoTerminal `simple/networks/solana/token_price/{mints}` |
| **Measure** staking yield instead of trusting an advertised one | 60 days of hourly prices for the staking coin and for SOL; divide them, take each day's median, fit the growth over all 60 days. Used only when r2 is 0.90 or more, the result is between 4% and 11% a year, and the coin's newest price is no more than 48 hours older than SOL's (see "Staking window" below) | `coins/{id}/market_chart?vs_currency=usd&days=60` |
| Stablecoin risk | lowest price in the newest 30 days of that chart | same chart endpoint |
| Staking coin risk | deepest fall of the coin against SOL in the newest 30 days | same series |
| Exit risk | USD sitting in the coin's real trading pools | GeckoTerminal `networks/solana/tokens/{mint}/pools` |
| Issuer risk | whether the issuer can freeze the coin, how concentrated holders are | GeckoTerminal `networks/solana/tokens/{mint}/info` |
| Cost of a move in USD | value in minus value out at market price | spot prices |
| More staking coins | every coin in CoinGecko's "Liquid Staked SOL" category with a market cap of at least $5M that the registry lacks, appended by `tools/add-cg-lsts.py` | `coins/markets?vs_currency=usd&category=liquid-staked-sol&per_page=250`, mint from `coins/list?include_platform=true` (`platforms.solana`), decimals and symbol from GeckoTerminal `networks/solana/tokens/{mint}/info` |
| Value of the wallet's other coins | `value_usd` summed over balances whose mint is not in the registry, is not SOL and is not a pool share shown as a holding; null values skipped. Pro key only, at most 3 s, `otherUsd: null` otherwise. Never changes the total, holdings or suggestions | `onchain/wallets/{address}/balances?networks=solana` (Pro) |

| Liquidity pools in All rates | pair, liquidity, volume | GeckoTerminal `networks/solana/tokens/{mint}/pools?page=` |

GeckoTerminal is CoinGecko's on-chain data. Without a key the public GeckoTerminal API is used.
With `COINGECKO_API_KEY` set, the same calls go to the CoinGecko API (`/onchain/...`): Pro keys use
`https://pro-api.coingecko.com/api/v3/onchain` with `x-cg-pro-api-key`, demo keys the public host
with `x-cg-demo-api-key`. The key never reaches the browser.

Credit: "Data by CoinGecko API" (link `https://www.coingecko.com/en/api`) as text directly under
Top yields, All rates, Your wallet (when holdings show) and each pools table, in every load state.
Pool tables add "Pool data by GeckoTerminal". The footer always lists the CoinGecko credit first.
The credits list from `/api/yields` is, in order: CoinGecko, GeckoTerminal, DefiLlama, Jupiter Lend,
Kamino Lend. Jupiter's backup prices have no line of their own (owner decision, 11 Dec 2026).

### Price order (`getPricesUsd` in `src/lib/server/prices.ts`)
1. CoinGecko `simple/price`, when the coin has a CoinGecko id and its price was updated in the last 6 hours.
2. Jupiter `GET https://lite-api.jup.ag/price/v3?ids={mint},{mint}` for whatever is still missing. No key,
   at most 40 mints a call, 5 second timeout, no retry. A price counts only when `usdPrice` is a finite
   number above zero. A mint Jupiter does not know is missing from its answer.
3. GeckoTerminal `simple/networks/solana/token_price/{mints}` for whatever is still missing.

A source that fails passes its mints to the next. A mint with no price anywhere is missing from the
result and shows as unknown, never as zero. `PriceUsd.source` names the source used.

Why Jupiter comes before GeckoTerminal (observed 10 Dec 2026): CoinGecko had a fresh price for 28 of
the 34 registry coins. Its price for dSOL, dfdvSOL and bonkSOL was 51 days old, and dynoSOL, fwdSOL and
sctmSOL have no CoinGecko id. GeckoTerminal's simple price gave dSOL $68.05 (its dSOL pools showed $68
to $169, stale pools); Jupiter said $76.22 and a real swap gave 0.065761 dSOL for 5 USDC ($76.0). With
GeckoTerminal's price a 5 USDC move into dSOL showed a total cost of $0.56; with Jupiter's it shows $0.01.

Known limit, measured 10 Dec 2026 at 04:35 SGT while SOL was falling: Jupiter's price for a coin that
trades rarely can lag. Against the middle of a real $500 buy and sell quote it was 2.2% high for dSOL,
1.7% for bonkSOL, 2.1% for fwdSOL, 1.0% for dfdvSOL and 0.5% for sctmSOL, when CoinGecko's fresh price for
JitoSOL was 0.2% to 0.4% high by the same test. So the USD value and the swap cost shown for those six
coins can be off by about 2% in a fast market. The amounts of coin in a plan come from the swap quote and
are not affected. GeckoTerminal's price for dSOL was 10.7% off in a quiet hour, so Jupiter stays second.

Jupiter's free API answers 429 when it is busy (10 Dec 2026: 16 of 25 calls 0.4 seconds apart were refused, and
one live plan in twelve for dSOL fell through to GeckoTerminal's price). So the last price Jupiter gave for a
coin is kept for 15 minutes (`JUP_KEEP_MS` in `prices.ts`) and stands in when a call is refused, stamped with
the time Jupiter gave it. On a server that has just started and is refused on its first call, GeckoTerminal
still answers.

### Staking window (`src/lib/server/lst.ts`)
Charts are fetched for 60 days (CoinGecko returns hourly points up to 90 days) and cached under
`cg:chart60:{id}`. The same fit over different windows, against what three issuers report themselves
(read 10 Dec 2026, APY in percent):

| Coin | Issuer | 30 days | 45 | 60 | 75 | 90 |
|---|---|---|---|---|---|---|
| JitoSOL (kobe.mainnet.jito.network stake_pool_stats, mean daily APY) | 4.83 to 4.88 | 4.43 | 4.83 | 4.95 | 4.91 | 4.74 |
| mSOL (api.marinade.finance/msol/apy/Nd) | 5.04 to 5.17 | 4.50, not trusted | 5.42 | 5.12 | 5.63 | 5.65 |
| bSOL (stake.solblaze.org/api/v1/apy, base) | 4.94 | 4.06 | 4.81 | 4.83 | 4.96 | 5.03 |

Trusted and current: 5 of 19 staking coins at 30 days, 9 at 45, 10 at 60, 12 at 75, 13 at 90. The 60 day
fit is within 0.12 points of all three issuers; the 30 day fit is 0.4 to 0.9 points low.

48 hour rule: the coin's newest price must be no more than 48 hours older than SOL's newest price.
Otherwise the rate is not trusted and the reason reads "CoinGecko's price history for it stops N days
ago". Without it dSOL, whose history stopped 51 days before, still fits well and would pass.

The deepest fall against SOL and a stablecoin's lowest price use only the newest 30 days of the chart,
so their sentences ("in the last 30 days") stay true.

DefiLlama fallback (round 12, owner's decision, 10 Dec 2026): when CoinGecko gives no trusted rate, the
venue takes `apyMean30d` from the coin's DefiLlama staking row (`llamaStakingRate` in `llama.ts`). The
row is found by project and symbol together (`LLAMA_STAKING_PROJECTS`), never by symbol alone, with
wrapped SOL alone underneath. It is used only when the pool holds at least $1M and the mean sits
between MIN_SANE_APY and MAX_SANE_APY. The rate then reads `method: 'protocol'`, `source: 'DefiLlama,
30 day average'`, and an info flag says why. The mean, not `apy`, because the current figure moves
with each epoch. Against the issuers that day: JitoSOL 4.92 (Jito 4.88), mSOL 5.17 (Marinade 5.17),
bSOL 4.94 (SolBlaze 4.94). Result on 10 Dec 2026: 10 of 19 from CoinGecko, 7 from DefiLlama (BNSOL,
dfdvSOL, dSOL, hSOL, JSOL, bbSOL, bonkSOL), gtSOL and stSOL not measured (no DefiLlama row).

## How exchanges show a pool's rate (read on 9 Dec 2026)

yield0r's pool fee yield follows the common headline: the last 24 hours of gross trading fees over pool size,
as a yearly rate. The 7 day figure is kept in Details.

- Raydium API `pools/info/ids` (SOL/USDC standard pool): `day.apr` equals `day.volumeFee` x 365 / `tvl` to two
  decimals, and `day.volumeFee` equals `day.volume` x `feeRate`, so it is gross fees. The test fixture
  `lp-wallet-share.json` shows the same: `day.apr` 19.77, worked out 19.767.
- Raydium docs, https://docs.raydium.io/algorithms/clmm-apr: the APR on the Raydium UI is the realised fee APR
  over the past 24 hours, projected to a year.
- Orca API `https://api.orca.so/v2/solana/pools`: the top level `yieldOverTvl` equals `stats.24h.yieldOverTvl`,
  and `stats.24h.fees` equals volume x fee rate.
- Meteora API `https://dlmm.datapi.meteora.ag/pools`: `apr` equals `fee_tvl_ratio.24h`; Meteora's docs name the
  headline "24h Fee / TVL %".
- DefiLlama yield server README, APY methodology (https://github.com/DefiLlama/yield-server): fee based APY values
  should be worked out over a 24 hour window.

## Sources checked live on 3 Dec 2026 (samples saved in `test/fixtures/`)

**DefiLlama** `GET https://yields.llama.fi/pools` (10.9 MB, cache hard). Solana has 4,371 pools.
Fields: `apy apyBase apyReward apyMean30d apyPct1D apyPct7D chain exposure ilRisk pool poolMeta
project stablecoin symbol tvlUsd underlyingTokens`. Fixture: `llama-solana-slim.json` (466 pools).

**CoinGecko, no key** `https://api.coingecko.com/api/v3`
- `simple/price?ids=a,b,c&vs_currencies=usd&include_24hr_change=true`: many ids per call. Works.
- `simple/token_price/solana?contract_addresses=`: **one address per call** without a key.
- `coins/{id}/market_chart?vs_currency=usd&days=30`: 721 hourly points. With `&interval=daily`: 31.
  yield0r now asks for `days=60`; hourly points are returned up to 90 days.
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
- `GET price/v3?ids={mint},{mint}` (checked 10 Dec 2026, no key): one object keyed by mint, each with
  `usdPrice liquidity blockId decimals priceChange24h`; an unknown mint is missing. 40 mints in one call
  all answered. Fixture: `data-jup-price-v3.json`.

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

**Raydium** `https://api-v3.raydium.io` (no key)
- `GET pools/info/ids?ids=a,b`: per pool `type programId pooltype lpMint{address,decimals} lpAmount lpPrice
  mintAmountA mintAmountB mintA mintB tvl day week`. Fixture: `raydium-pool-info.json`.
- `GET pools/info/lps?lps=<mint>,<mint>`: `data` in the order asked, the pool (same shape) for a mint that is
  a Raydium LP coin, `null` for any other mint. Fixtures: `raydium-lps.json`, `lp-wallet-share.json`.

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
| Liquid staking | staking coins in the registry (`isLst`), including those from the CoinGecko category | **measured** from CoinGecko history. When the measurement is missing or not trusted, DefiLlama's 30 day average for the coin's own staking row (see Staking window). With neither, the venue is marked `rateUnknown`: shown as "Not measured", ranked last, never suggested | yes, by swapping SOL for the coin. A coin that came in only through the CoinGecko category is movable only when the pool depth yield0r counts for it (the `thin-exit` figure) is known and at least $1M; otherwise its row links to a Jupiter swap (`stakingActionable` in `risk.ts`) |
| Watch only | up to 15 other Solana single-coin pools on DefiLlama with at least $10M. A DefiLlama staking row for a coin the board measures itself (matched by `llamaStaking`) is dropped, so no coin is listed twice. A pool DefiLlama lists twice (same coin, rate within 0.01 points, size within 1%) is shown once | DefiLlama | no, its row links to the protocol's app |
| Liquidity pool | pools from `/api/lps`, appended to All rates when they arrive | fee yield (`lpFeeYield` in `src/lib/lp-yield.ts`, one rule everywhere): the last 24 hours of gross trading fees / liquidity x 365 x 100, the headline rate Raydium, Orca and Meteora each show; else, only when there is no 24 hour figure, 7 day fees / liquidity x 365/7 x 100 from Orca (`stats.7d.fees`) or Raydium (`week.volumeFee`) when it fits volume at the fee rate. Details names the window and, under a 24 hour headline, adds "Over the last 7 days it was X%." when the 7 day figure is known. Null, shown "Not reported", when either input is missing or liquidity is 0 or less | only Raydium standard pools that pass the pool admission rule below (they carry `move`). Every other pool's row links to the pool's page. No pool is ever in Top yields, suggestions or wallet earnings |

All rates shows every row in one list, highest rate first, unknown rates last. Filters: category
(Lending, Liquid staking, Liquidity pool, Other), asset type (Stables, SOL, Other), asset (a pool
matches either coin), protocol, search over coin, venue and pair, and sort (rate, size, 30 day
average). Category: Jupiter Lend and Kamino Lend are Lending; staking coins are Liquid staking; a
watch row naming a lending market is Lending, one that takes plain SOL otherwise is Liquid
staking, anything else is Other. The first 15 rows show, then "Show all N".

Family rule: automatic suggestions never change what the user is exposed to; a move the user picks
may, and the plan says so. SOL family suggestions move among SOL
and staking coins. USD family moves among stablecoins, and when the coin itself changes (USDC to
USDS) the suggestion and the plan say so, because the issuer changes. OTHER moves only to a venue
for the very same coin.

### Where a row yield0r cannot maxx into links (checked 10 Dec 2026)

Each row of All rates has one action next to Details. A row yield0r can maxx into (a venue that is
`actionable` and not `watch`, or a pool that carries `move`) has "Maxx here". Every other row has
"Go to <place>", a link in a new tab, and a `?` tooltip saying the user must do it on that site. The
screen never says in words whether a row can be maxxed: no "Compare only", no filter for it. The rules
live in `elsewhere()` in `src/lib/client/elsewhere.ts`; a URL is built only from an address or mint
our own API gave, and passes `safeUrl`. When no safe link can be made the row has no action.

| Row | Link | Checked 10 Dec 2026 |
|---|---|---|
| Orca, kind `concentrated` | `https://www.orca.so/pools/<address>` | page showed the pair |
| Raydium CLMM | `https://raydium.io/clmm/create-position/?pool_id=<address>` | page showed the pair |
| Meteora, kind `concentrated` (DLMM) | `https://app.meteora.ag/dlmm/<address>` | page showed the pair |
| Meteora, kind `other` | `https://app.meteora.ag/pools/<address>` | page showed the pair for the 4 that are DAMM pools. The other 9 of 13 were DLMM pools wrongly left `other` (they hang on a "DAMM V1" page here): `enrichDlmm` read only Meteora's first 100 pools. It now looks each missed pool up at `dlmm.datapi.meteora.ag/pools/<address>`; a 404 means a DAMM pool and it stays `other`. Checked 10 Dec 2026: 9 answered as DLMM, 4 answered 404 |
| PancakeSwap v3 | `https://pancakeswap.finance/liquidity/pool/sol/<address>` | page showed the pair |
| Orca `other`, Byreal, PumpSwap, any other dex | the pool's GeckoTerminal page (its `sourceUrl`, only when it is exactly `/solana/pools/<address>`), "Go to GeckoTerminal" | none of these has a pool page of its own that worked |
| Watch venue | the protocol's app from `LLAMA_APP_URLS` in `llama.ts` (Kamino Lend, Jupiter Lend, Onre, SOL Strategies, JagPool); any other slug keeps the DefiLlama pool page, "Go to DefiLlama" | each app answered 200. DefiLlama's own `url` field is not used: Jupiter's carries a referral code |
| Staking coin yield0r cannot maxx into | `https://jup.ag/swap?sell=<wrapped SOL>&buy=<mint>`, "Go to Jupiter" | SOL to sell and the coin to buy for PSOL, hyloSOL, bonkSOL, JSOL, BGSOL, gtSOL, stSOL. Jupiter did not name MXSOL, so MXSOL (`JUPITER_UNNAMED`) links to its issuer site, "Go to Mexc" |

## Where money can sit (`Protocol`)

`wallet` (idle coins), `jupiter-lend`, `kamino-lend`, `lst` (a staking coin held in the wallet) and
`raydium-lp` (a share of a Raydium standard pool, held in the wallet as the pool's LP coin).

Pool admission rule (`raydiumMove` in `lp-fees.ts`, one tested function). A pool row carries
`move: { lpMint, lpDecimals }` only when all hold: Raydium returned the row's exact address with the
same two mints; `type` is `Standard`; `programId` is the AMM v4 program exactly (CPMM pools are not
built: their instructions differ); `pooltype` does not contain `StablePool`; both coins are in the
registry; `lpMint.address` and `lpMint.decimals` are present. Every other pool has no `move` field.

Pool share holding (`lp-holdings.ts`). After the wallet's balances are read, the token mints not in
the registry (at most 20, largest raw balance first) go to Raydium `pools/info/lps` in one call within
3 s. Each answer that passes the admission rule becomes a holding: `id` `raydium-lp:<pool>`,
`venueId` null, `token` the LP coin named "A/B LP" ("Raydium A/B pool share", family OTHER, no
CoinGecko id), `amount` the LP coin balance, and `lp` with each coin's part (balance / `lpAmount` x
`mintAmount`, cut to the coin's decimals) and `feeAprPct`, the pool's fee yield by the pool rows' own
rule, so the last 24 hours of fees first (null when not known). Its USD value is the two parts at `getPricesUsd` prices (CoinGecko first);
null when either price is missing. `currentApy` 0 with `rateUnknown`, `earningPerYearUsd` null: a
pool's fee yield is not a personal return, so the share stays out of the earnings totals. It counts
in `totalUsd`, not in `otherTokens` or `otherUsd`, and gets no automatic suggestion. When Raydium fails
or runs out of time there is no share holding and one warning: "Raydium did not answer, so pool
shares in this wallet are not shown."

How moves into and out of a pool are built: `docs/POOL-MOVES.md`.

## Risk flags (each is one sentence with its number and its source)

The flags are in every API answer. Since round 12 (10 Dec 2026) no screen shows them, as a word, a
badge, a tooltip or a list. The client still uses them: a place with a danger flag is kept out of
suggestions, "Where to?", Top yields and the headline rate, with no line saying so.

| Code | Fires when | Level |
|---|---|---|
| `reward-share` | rewards are over 30% of the rate | caution |
| `rate-above-mean` | today's rate is over 1.5 times the 30 day mean and at least 1 point above it | caution |
| `small-pool` | under $5M deposited; under $1M | caution; danger |
| `peg-low` | stablecoin's lowest price in 30 days: always shown; under $0.995; under $0.98 | info; caution; danger |
| `lst-dip` | deepest fall against SOL in 30 days: always shown; over 1%; over 2% | info; caution; danger |
| `thin-exit` | USD in the pools yield0r counts for the coin (over a week old, both coins in the registry, among the first 20 GeckoTerminal lists): always shown for staking coins, at any amount; any other coin under $1M | info; caution |
| `can-freeze` | the issuer holds a freeze key | info |
| `not-checked` | a check could not run because its data was missing | info |

Thresholds are ours and are stated in the README as such.

Why two lines moved on 10 Dec 2026, when 17 of 31 movable rows said "Caution":
- `lst-dip` caution went from over 0.5% to over 1%. At 0.5% it flagged JitoSOL (0.59%), JupSOL (0.51%),
  bbSOL (0.58%), hSOL (0.68%) and BNSOL (0.69%): the noise of two prices sampled at different moments.
  Only INF (1.41%) was over 1%. Danger over 2% is unchanged.
- `thin-exit` is only ever `info` for a staking coin; the sentence and number stay in the API answer. Selling
  $250,000 of each of the 11 movable staking coins for SOL through Jupiter lost under 0.13% against
  selling $100 (vSOL 0.127%, hSOL 0.088%, JupSOL 0.065%, the rest less), while this count flagged 5 of
  them: they leave through their stake pools, not through the trading pools counted. For any other coin
  the caution under $1M is unchanged, and so is the $1M gate for staking coins that come only from
  CoinGecko's category (`stakingActionable`).

## API (all under `src/app/api`, all `GET`/`POST` JSON, shapes in `src/lib/types.ts`)

- `GET /api/yields` -> `YieldsResponse`. Never waits more than 8 s: slow measurements arrive on a
  later call and the venue carries `not-checked` and `rateUnknown` until then.
- `GET /api/portfolio?address=` -> `Portfolio`. 400 with `{error}` for a bad address.
- `POST /api/move/plan` body `MoveRequest` -> `MovePlan` (200 even when `ok` is false).
- `POST /api/move/send` body `SendRequest` -> `SendResponse`. Relays only a transaction with one signer
  and at least one Jupiter Lend, Jupiter swap or Kamino Lend instruction.
- `GET /api/move/status?signature=&lastValidBlockHeight=` -> `StatusResponse`.

## Liquidity pools in All rates

There is no separate pools page: `/pools` redirects home and every pool is a row of All rates. Pool rows are for comparison. It must not create a wallet suggestion or count pool income in portfolio earnings. Only a pool that carries `move` can be the end of a move the user picks. Use the registered mint addresses, not token names. Keep data source and observation time visible. A pool trading fee is not a personal return. Missing fee income, incentives and historical returns are unknown, not zero.

Why pool searches came back incomplete (found 10 Dec 2026): the live site once answered "1 coin
search was incomplete" after a 71 second cold start, then "7 searches were incomplete" with 60 pools
instead of 70. Two causes. GeckoTerminal does not list dynoSOL, so its search failed every time; a 404
now counts as a finished search with no pools. And a hosted function is frozen once it answers, so a
refresh started after an older reading was sent stopped half way and its shorter list replaced the
fuller one (inferred from the behaviour, not seen in Vercel's logs). Now `/api/lps` keeps the function
open with `after` until the refresh ends, a failed search gets one more try after 20 seconds, and a
refresh with more incomplete searches than the stored answer never replaces it (`lp:directory:v5`, bumped in round 13 so pools stored with the wrong Meteora kind are not reused).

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
- Moving native SOL from the wallet leaves 0.02 SOL for fees. With "max" that is taken off; a typed amount
  above what may leave is refused: "Only X SOL can move from this wallet: 0.02 SOL stays behind to pay fees."
- The plan screen has an amount box (see docs/DESIGN.md). A typed amount goes in the request as whole coins;
  the holding's whole movable amount goes as "max", so a full move keeps the exact "max" path. The client
  keeps the same 0.02 SOL (`SOL_KEEP` in `src/lib/client/amount.ts`, tested against `SOL_KEEP_LAMPORTS`).
  Payback uses the money that moves: the holding's USD value x planned amount / holding amount.
- Every plan is simulated on mainnet before the user sees it. A plan that fails simulation is
  shown as failed with the reason. It is never offered for signing.
- Top level instructions must belong to an allowlist of programs. The wallet must be the only signer.
- The plan shows: steps, amount in, expected and minimum out, price impact, network fee, rent,
  swap loss in USD, and the payback time from `breakEven`.
- A pasted address (no wallet) gets the same plan and simulation, marked **practice run**. It cannot sign.

## Not in v0.1 (listed on the site in the under construction strip)

Borrowing and leveraged positions. Pool deposits and withdrawals work for Raydium standard pools
only; concentrated pools (Orca, Raydium CLMM, Meteora DLMM) link out because a deposit there
needs a price range. Kamino vaults. Claiming rewards.
More protocols. Automatic rebalancing.
