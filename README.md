# yield0r

Find where your Solana coins earn more, and move them with one wallet approval.

yield0r reads a wallet, shows what each coin earns where it sits, lists better places for the
same kind of coin, and builds the maxx: take it out, swap if the coin changes, put it in. Every
rate names its source. Risk flags are worked out on the server for every place; they are not shown
on screen, but a place with a danger flag is never offered. yield0r never holds money and never
sees keys. The wallet signs every maxx.

Built for the Long Tail hackathon (CoinGecko API and Superteam), Trading and Financial Markets
track. All of the code in this repository was written from 3 December 2026.

## Status on 3 December 2026

Working and checked:

- The rates list: 46 places on the day of writing (8 Jupiter Lend vaults, 13 Kamino Lend
  reserves, 10 liquid staking coins, 15 others to compare against).
- A wallet view for any address: holdings, yearly earnings, and up to three better places for
  each coin. A share of a Raydium standard pool held in the wallet shows as a holding, valued from
  its two coins, so it can be moved out again. It counts in the wallet total but not in yearly
  earnings, because a pool's fee yield is not a personal return, and it gets no automatic suggestion.
- A move plan for each suggestion, built as unsigned Solana transactions and test-run on
  mainnet before it is shown.

On 4 December 2026, the local preview used the CoinGecko Pro API on the server. Live checks covered spot prices, 30 days of SOL price history and Solana trading pools. The browser does not need an API key.

Not yet proven:

- **No real wallet has signed a yield0r move.** Every move so far was built and test-run on
  mainnet with Solana's simulation, which signs and sends nothing. Connecting a wallet in the
  browser and signing is wired but untested.
- Two of the 19 staking coins (gtSOL and stSOL) show "Not measured" on 10 December 2026: neither
  CoinGecko nor DefiLlama gives a rate yield0r can use for them.

## Run it

Needs Node 24 (built and tested on v24.22.1).

```bash
npm install
cp .env.example .env.local      # optional: add a CoinGecko key and a private Solana RPC
npm run dev                     # http://localhost:3000
```

Without a key yield0r uses the public endpoints, which are slow and rate limited: the first
load of the rates takes a few seconds, and staking rates fill in over the next minutes as 30
days of price history arrive for each coin. The public Solana RPC also refuses bursts, so a
private `SOLANA_RPC_URL` is strongly advised for real use.

`/lab` shows every screen state on sample data, with each number labelled as a sample.

Checks:

```bash
npm test                        # unit tests, on saved API samples in test/fixtures
npm run typecheck
npm run lint
python3 tools/lint-design.py    # the design rules in docs/DESIGN.md (needs Pillow)
LIVE=1 npx vitest run test/live # against the real sources. Simulation only, nothing is signed or sent
```

## How the CoinGecko API is used

CoinGecko data does five jobs here. Without it there would be no measured staking rates, no
coin risks and no dollar values.

1. **Staking rates are measured, not copied.** For each liquid staking coin yield0r fetches 60
   days of hourly prices for the coin and for SOL (`/coins/{id}/market_chart?days=60`), divides one
   by the other, takes each day's median, and fits the yearly growth of that ratio. A staking coin
   is worth a little more SOL every day, and that slope is the staking yield. A rate is shown
   only when the fit is clean (r2 of 0.90 or more), lands between 4% and 11% a year, and the
   coin's newest price is no more than 48 hours older than SOL's. Otherwise the coin shows "Not
   measured" with the reason, and is never ranked or suggested. CoinGecko is the only source of
   staking rates.
2. **Risk comes from the same history.** For a stablecoin: its lowest price in the newest 30 days.
   For a staking coin: its deepest fall against SOL in the newest 30 days.
3. **Prices** for every holding and every cost come from `/simple/price` first. A price CoinGecko
   last updated more than 6 hours ago is not used.
4. **Which staking coins are listed** comes from CoinGecko too. Besides the coins found on
   Jupiter and Kamino, every coin in CoinGecko's "Liquid Staked SOL" category with a market cap of
   at least $5M is listed (`/coins/markets?vs_currency=usd&category=liquid-staked-sol`, with its
   Solana mint from `/coins/list?include_platform=true`). Its rate is measured the same way. yield0r
   offers a move into one of these only when at least $1M sits in the trading pools it counts for
   the coin; otherwise the row links to a Jupiter swap from SOL into the coin.
5. **The wallet's other coins.** `/onchain/wallets/{address}/balances?networks=solana` (Pro key)
   gives the USD value of the coins in a wallet that yield0r does not track, so the wallet can say
   what they are worth. Without a Pro key, or when it does not answer within 3 s, that value is
   left unknown.

On-chain data comes from GeckoTerminal (CoinGecko's on-chain API):

- `/networks/solana/tokens/{mint}/pools`: how much money sits in trading pools for a coin, which
  is how easily it can be sold. A pool counts only when it is over a week old and both of its
  coins are on yield0r's list. That rule exists because on 1 December a day old pool claimed
  $2.3 billion against SOL.
- `/networks/solana/tokens/{mint}/info`: whether the issuer can freeze the coin, and how much of
  it the ten largest wallets hold.
- `/simple/networks/solana/token_price/{mints}`: a price when CoinGecko has none.

- `/networks/solana/tokens/{mint}/pools?page=`: the liquidity pools listed at the
  end of All rates (pair, liquidity, volume).
- `/networks/solana/pools/{address}/ohlcv/day`: daily price and volume history for one pool, served by
  `/api/lps/{address}/history`. The site stopped asking for it when the pools page went.

With `COINGECKO_API_KEY` set, every GeckoTerminal call goes to CoinGecko's own API under `/onchain`
with the key (a Pro key uses `https://pro-api.coingecko.com/api/v3/onchain` and the
`x-cg-pro-api-key` header). Without a key the public GeckoTerminal API is used. The key stays on
the server.

CoinGecko remains the first source for every price and for staking rates. When
CoinGecko has no fresh price for a coin, Jupiter's price API (`lite-api.jup.ag/price/v3`, no key)
fills it, and GeckoTerminal's token price fills whatever is still missing. A coin with no price
anywhere shows as unknown, never as zero. Jupiter comes before GeckoTerminal because on 10 December
2026 GeckoTerminal priced dSOL at $68.05 while Jupiter said $76.22 and a real swap gave $76.0, which
made a 5 USDC move into dSOL look like it cost $0.56 when it costs about $0.01. That day CoinGecko's
price for dSOL, dfdvSOL and bonkSOL was 51 days old, and dynoSOL, fwdSOL and sctmSOL have no
CoinGecko id. The credits list "Prices for coins CoinGecko does not cover by Jupiter".

Why 60 days and not 30: on 10 December 2026 the 60 day fit was within 0.12 points of what Jito,
Marinade and SolBlaze report themselves, while the 30 day fit was 0.4 to 0.9 points low, and 60 days
measured 10 of 19 staking coins against 5. The table is in `docs/SPEC.md`. The 48 hour rule is there
because dSOL's history stopped 51 days before and still fitted well.

When CoinGecko cannot give a staking coin a trusted rate, the site shows DefiLlama's 30 day average
for that coin (`apyMean30d` from `yields.llama.fi/pools`), labelled "DefiLlama, 30 day average".
The row must be the coin's own staking project and symbol, hold at least $1M, and give 4% to 11%.
On 10 December 2026 DefiLlama's averages matched what the issuers report: JitoSOL 4.92 against
Jito's 4.88, mSOL 5.17 against Marinade's 5.17, bSOL 4.94 against SolBlaze's 4.94. That day 10
staking rates came from CoinGecko, 7 from DefiLlama, and 2 were not measured.

Credits are text links, never redrawn logos, following CoinGecko's attribution guide. "Data by
CoinGecko API" sits directly under Top yields, All rates and Your wallet (when holdings show), and
All rates adds GeckoTerminal for its pool rows. These lines show in every state, including while
loading and after an error. All rates also says: "Rates shown are from data. yield0r is not
responsible for losses. Do your own research."

Other sources, and what for:

- **Jupiter Lend** and **Kamino Lend**: their own lending rates, and the deposit and withdrawal
  instructions for a move.
- **DefiLlama**: 30 day averages and daily changes for lending rows, and the watch rows (other
  Solana pools of at least $10M that yield0r cannot maxx into).
- **Orca** and **Raydium** public pool APIs: 24 hour and 7 day trading fees, fee per trade and
  incentives for their own pools.
- **Meteora** DLMM API: 24 hour trading fees for Meteora DLMM pools.

## All rates

One list of every rate, highest first: lending, liquid staking, watch rows and liquidity
pools. Filters for category, asset type, asset, protocol and a search box narrow it, with a live
count and a Clear button. Each row names its category and what you earn: interest, staking
rewards, or trading fees (plus incentives when a pool reports some).

Pool rows arrive after the rest, because the pool list can take about 30 seconds on a cold
start. A pool's rate is its fee yield: the last 24 hours of fees over liquidity, times 365, which is
the headline rate Raydium, Orca and Meteora each show. Only a pool with no 24 hour figure uses its
last 7 days instead. Details says which, and gives the 7 day figure too when it is known. A pool
without a fee figure or a size shows "Not reported". Pools are never in Top yields, never
suggested and never in wallet earnings. A move the user picks can go into or out of a Raydium
standard pool (constant product, on Raydium's AMM v4 program, both coins on yield0r's list, not a
stable pool); those rows carry `move`.

Each row has one action next to Details: "Maxx here" when yield0r can maxx into it, else "Go to
<place>", which opens the pool or app in a new tab, with a `?` that says the user must do it on that
site. Links checked on 10 Dec 2026: Orca concentrated pools, Raydium CLMM, Meteora DLMM and PancakeSwap v3
open the pool on the exchange; Meteora's other (DAMM) pools open at `/pools/<address>`; Orca's older pools, Byreal, PumpSwap
and any other exchange open the pool on GeckoTerminal; watch rows open Kamino, Jupiter Lend, Onre,
SOL Strategies or JagPool (else DefiLlama); staking coins open a Jupiter swap from SOL into the coin,
except MXSOL, which Jupiter did not name, so it opens Mexc. The rules are in
`src/lib/client/elsewhere.ts`; docs/SPEC.md has the table.

## How Solana is used

- **Reads.** A wallet's SOL and token balances (Token and Token-2022) come from a Solana RPC.
  Positions come from Jupiter Lend and Kamino.
- **Builds.** A move becomes one version 0 transaction when it fits in 1,232 bytes, otherwise
  two or three. The instructions come from Jupiter Lend, Jupiter's swap and Kamino Lend, packed with
  their address lookup tables.
- **Raydium pool moves.** Moves into and out of Raydium standard pools (AMM v4) add or remove
  liquidity in the pool and hold the share as the pool's LP coin in the wallet. Raydium's public API
  (`pools/info/ids`, `pools/info/lps`) says which pools qualify and which wallet coins are pool
  shares. How these moves are built: `docs/POOL-MOVES.md`.
- **Guards.** Before a plan is returned, every instruction must call a program on a short
  allowlist, the wallet must be the only signer and the fee payer, and Solana's own programs may
  only wrap SOL and open the wallet's own accounts. A token transfer or an approval is refused.
- **Tests.** Every plan is simulated on mainnet. A plan that fails is shown with the reason and
  is never offered for signing.
- **Signs and sends.** The wallet signs once (`signAllTransactions`). The server relays the
  signed transactions in order and reports when each lands. It never signs.

## Risk flags

Each is one sentence with its number and its source, in the API answer. The site does not show them:
it uses them to keep danger places out. The thresholds are yield0r's own choices.

| Flag | Caution | Danger |
|---|---|---|
| Rewards as a share of the rate | over 30% | |
| Today's rate against its 30 day average | over 1.5 times and 1 point above | |
| Money deposited | under $5M | under $1M |
| Stablecoin lowest price in 30 days | under $0.995 | under $0.98 |
| Staking coin deepest fall against SOL in 30 days | over 1% | over 2% |
| Money in trading pools (not a staking coin) | under $1M | |

A place with a danger flag is never suggested, never in "Where to?", never in Top yields and never
the headline rate.

For a staking coin the money in trading pools is always in the flags but never raises a caution: on 10 December 2026 selling $250,000 of each of the 11 movable staking coins through
Jupiter lost under 0.13%, because they leave through their stake pools and not the trading pools
counted. The fall against SOL caution moved from 0.5% to 1% the same day: at 0.5% it flagged the
five largest staking coins for falls of 0.51% to 0.69%, which is the noise of two prices sampled
at different moments.

## Liquidity pools

Pools are listed in All rates on the home page, by fee yield; there is no separate pools page, and
`/pools` sends visitors home. Both token addresses must be in the registry. The list excludes pools
seven days old or younger and pools reporting less than $100,000 in liquidity. Discovery is bounded;
it is not a list of every pool on Solana.

Fees belong to the whole pool. Incentives are separate. Neither is the net return of a wallet position.
Only Raydium standard pools can be the end of a maxx the user picks; every other pool links to its own page.

## Not built yet

Borrowing and leveraged positions. Pool deposits and withdrawals work for Raydium standard pools
only; concentrated pools (Orca, Raydium CLMM, Meteora DLMM) link out because a deposit there
needs a price range. Kamino vaults. Claiming rewards.
More protocols. Automatic rebalancing.

## Layout

- `docs/SPEC.md`: what it does and what was checked against each source.
- `docs/DESIGN.md`: the design rules. A 1997 dark theme and a Windows 95 light theme, square corners and stepped animation.
- `src/lib/server`: rates, prices, risk, wallets. `src/lib/server/move`: the move engine.
- `src/components`, `src/app`: the interface. `tools/pixels`: every picture, drawn by code.

Rates change. A higher rate usually means more risk. This is not financial advice.
