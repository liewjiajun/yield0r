<p align="center">
  <img src="docs/readme/logo.gif" width="512" alt="yield0r">
</p>

<p align="center"><b>Compare lending, liquid staking and liquidity pools on Solana. Maxx with one wallet approval.</b></p>

<p align="center">
  <a href="https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data"><img src="docs/readme/banner.gif" width="456" alt="Long Tail hackathon (CoinGecko API x Superteam), Trading and Financial Markets track participant."></a>
</p>

**Live app: https://yield0r.vercel.app**

Every screen state on sample data: https://yield0r.vercel.app/lab

| | |
|---|---|
| ![How yieldmaxxing works above Your wallet](docs/screenshots/1-home.png) | ![All rates: every lending, staking and pool rate](docs/screenshots/2-all-rates.png) |
| ![A maxx plan for staked JitoSOL, sample data](docs/screenshots/3-maxx-plan-sample.png) | ![A finished maxx, sample data](docs/screenshots/4-maxx-done-sample.png) |

Top row: the live home page on 13 Dec 2026 and All rates on 11 Dec 2026. Bottom row: sample states from `/lab`.

## Words in this README

| Word | Meaning |
|---|---|
| **place** | A lending market, a staking coin or a liquidity pool. |
| **rate** | A yearly estimate, shown as a percent. Rates can change. |
| **maxx** | Move a coin to a different place. Some moves change what you hold. |

## What it does

<p align="center">
  <img src="docs/readme/tabs.png" width="192" alt="A tired wojak in front of a monitor with too many windows open">
  <br><i>me when I check every lender, staking coin and pool by hand</i>
</p>

You can check rates across Solana without opening a tab for each place. For example, if you
lend USDC, you can compare another lender with a SOL/USDC pool. The pool changes what you hold.

### How yieldmaxxing works

1. **Check your coins.** Paste a Solana address or connect Phantom, Solflare or Backpack.
   **Your wallet** shows what each supported coin earns at its current rate.
2. **Choose a place.** Press **Other places** to open **Where to?** for that coin.
   Compare the rates and check whether the move changes what you hold.
3. **Review the plan.** Check the amount, swaps and fees. A pasted address lets you do a
   **Practice run**. To move your coins, connect your wallet and approve the plan once.
   A maxx can include up to three transactions.

**Also on liquidity pools** shows a separate option when a supported pool matches your coin
and reports fees for the last 24 hours. For example, to put USDC in the SOL/USDC pool, the plan swaps some
USDC for SOL. The row shows the whole pool's gross fee yield. It uses the last 24 hours of
fees to estimate a yearly rate. Your return can differ from this rate.

![A sample wallet shows a staking option and a separate SOL/USDC pool option](docs/screenshots/5-pool-option-sample.png)

Sample data from `/lab`. Here the wallet holds SOL, so the plan swaps some SOL for USDC.

**All rates** shows every place in one list. On 11 Dec 2026 it had 54 lending and staking
places and 68 liquidity pools.

**Where to?** shows every place that a coin can go to, in this sequence:

1. **Your wallet**, for a coin in Jupiter Lend or Kamino Lend. It takes the coin out to your
   wallet as it is.
2. **Your wallet**, for a staking coin. It swaps the coin back to SOL.
3. **Take both coins out**, for a pool share. You get the two coins of the pool back.
4. Places for the same kind of coin.
5. Places that change what you hold, under their own heading.

Here are three separate examples:

* **Liquid staking to lending.** Swap JitoSOL for USDC and lend the USDC.
* **Liquidity pools to lending.** Leave a SOL/USDC pool, swap the SOL for USDC and lend the USDC.
* **Lending to liquidity pools.** Take USDC out of lending, swap some for SOL and put both coins in a SOL/USDC pool.

yield0r does not hold your money. It does not see your keys. It does not take a fee. The server
builds transactions that are not signed. Your wallet signs them.

yield0r cannot maxx into some places yet. Those rows have a **Go to** link to a site that can.

## Built during the hackathon

The repository starts on 3 Dec 2026 (first commit `9e5ef55`). All of the code was written from that date.

| Date | What I added |
|---|---|
| 3 Dec | Rates, the wallet view, maxx plans with mainnet tests, the 1997 look |
| 7 Dec | Liquidity pools, Top yields, filters on All rates, the CoinGecko credit under every window |
| 8 Dec | Maxx between any lender, staking coin or Raydium standard pool, in up to three transactions. Coins from CoinGecko's "Liquid Staked SOL" category. Tooltips. |
| 9 Dec | An amount box to maxx part of a coin. Pool fee yield from the last 24 hours. |
| 10 Dec | A new try for a swap that fails for a short time. Staking rates over 60 days. DefiLlama rates for staking coins that CoinGecko cannot measure. |
| 11 Dec | Rows that yield0r cannot maxx into link to a site that can. Under **All**, each row in **Where to?** shows its kind of place. **Your wallet** in **Where to?** takes a coin out of lending, or swaps a staking coin back to SOL. The best rate box shows the place's logo and a **Maxx here** button. The wallet line tells you when a better place is shown below. |
| 13 Dec | Added **How yieldmaxxing works** above **Your wallet**. A separate pool option shows the pair, the gross fee yield and what the plan swaps. |

## Try it

<p align="center">
  <img src="docs/readme/yielding.png" width="192" alt="A wojak who cries with joy">
  <br><i>ahhhh i'm yieldmaxxinggg</i>
</p>

1. Open https://yield0r.vercel.app. Filter **All rates** by category without connecting a wallet.
2. To try the examples with sample data, open [the lab](https://yield0r.vercel.app/lab).
   Choose **Three holdings**. Look for **Also on liquidity pools** under USDC.
   Select **Plan: USDC into a pool, 3 transactions** from the **State** list to see the plan.
3. To check an address on the live site, paste it in **Your wallet**. Press **Look at this wallet**.
   Choose **Practice run** to see a plan. You cannot sign it with an address alone.
4. To move your coins, connect your wallet. Choose **Maxx it** for a supported option.
   Read the plan before you approve it. If the test fails, you cannot sign the plan.

## Run it on your computer

You need Node 24. I tested on v24.22.1.

```bash
git clone https://github.com/liewjiajun/yield0r && cd yield0r
npm ci
cp .env.example .env.local      # optional, see below
npm run dev                     # http://localhost:3000
```

`.env.example` has three settings. All three are optional.

| Setting | What it does |
|---|---|
| `COINGECKO_API_KEY` | Your CoinGecko key (Demo, Analyst or Pro). Hackathon builders can get a free Analyst key. |
| `COINGECKO_PLAN` | `demo` or `pro`. If you leave it empty, yield0r finds the plan with one call. |
| `SOLANA_RPC_URL` | Your own Solana RPC. The public RPC refuses many calls at one time. Use your own RPC to maxx with real money. |

Without a key, yield0r uses the public CoinGecko and GeckoTerminal APIs. I tested a fresh clone
with no key on 11 Dec 2026. The first `/api/yields` call answered in 7.5 seconds, with all 54
places and 15 of 19 staking rates. The other staking rates come in on later calls.

Only one thing needs a key: the value of the coins that yield0r does not know. It comes from
`/onchain/wallets`. Without a key, that value shows as unknown.

Checks:

```bash
npm test                        # unit tests on saved API answers in test/fixtures (578 passed on 13 Dec)
npm run typecheck               # next typegen && tsc --noEmit
npm run lint
python3 tools/lint-design.py    # the design rules in docs/DESIGN.md (needs Pillow)
LIVE=1 npx vitest run test/live # against the real sources: tests only, nothing is signed or sent
```

The unit tests use saved data. On 13 Dec, eight live simulations did not run because the tests
could not find suitable public wallets. The unit test count does not include these simulations.

The keys stay on the server. The browser never gets a key. This repository and its history have no key.

## How CoinGecko API is used

<p align="center">
  <img src="docs/readme/gecko.png" width="192" alt="A calm wojak with a green gecko on his shoulder">
  <br><i>me, after the gecko measured my staking rate</i>
</p>

CoinGecko is the main data source. Without it, yield0r has no measured staking rates, no dollar
values, no coin risk checks and no pool list.

All calls go from the server (`src/lib/server/coingecko.ts`, `geckoterminal.ts`):

- A Pro or Analyst key goes to `pro-api.coingecko.com` with `x-cg-pro-api-key`.
- A Demo key goes to `api.coingecko.com` with `x-cg-demo-api-key`.
- With no key, yield0r uses the public endpoints.

| Endpoint | What yield0r does with it |
|---|---|
| `/coins/{id}/market_chart?days=60` | **Measures staking rates.** Each day, a staking coin is worth a little more SOL. yield0r divides the coin's hourly price by the SOL price and takes the median of each day. Then it fits the yearly growth. Three conditions are below this table. |
| the same history | **Risk checks.** For a stablecoin: its lowest price in the last 30 days. For a staking coin: its largest fall against SOL. yield0r never offers a place with a danger flag. |
| `/simple/price` | **Dollar values** of every coin, rate and cost. yield0r does not use a price that is more than 6 hours old. |
| `/coins/markets?category=liquid-staked-sol` and `/coins/list?include_platform=true` | **Which staking coins yield0r lists.** It takes each coin in CoinGecko's "Liquid Staked SOL" category with a market value of $5M or more. The second call gives its Solana mint (`tools/add-cg-lsts.py`). |
| `/onchain/wallets/{address}/balances?networks=solana` | **The value of the other coins in a wallet**, the coins that yield0r does not know. |
| `/onchain/networks/solana/tokens/{mint}/pools` | **How easy it is to sell a coin:** the money in its trading pools. A pool counts only if it is more than 7 days old and yield0r knows both of its coins. On 1 Dec 2026 a pool one day old claimed $2.3 billion against SOL. |
| `/onchain/networks/solana/tokens/{mint}/pools?page=` | **The liquidity pools in All rates.** For each pool: the pair, the size and the volume of the last 24 hours. yield0r does not list a pool under $100,000 or a pool that is 7 days old or less. |
| `/onchain/networks/solana/tokens/{mint}/info` | If the issuer can freeze the coin, and how much the ten largest wallets hold. |
| `/onchain/networks/solana/pools/{address}/ohlcv/day` | 30 days of price and volume for one listed pool (`/api/lps/{address}/history`). |
| `/onchain/simple/networks/solana/token_price/{mints}` | A price for a coin that has no CoinGecko id. |

yield0r shows a measured staking rate only if all three conditions are true:

- The fit is clean: r2 is 0.90 or more.
- The rate is between 4% and 11%.
- The newest price of the coin is at most 48 hours older than the newest price of SOL.

With no key, the `/onchain` calls go to GeckoTerminal's public API (`api.geckoterminal.com/api/v2`).

**Staking rates on the live site, 11 Dec 2026, 19 staking coins:**

| Where the rate comes from | Coins |
|---|---|
| CoinGecko price history, 60 days | 10 |
| DefiLlama, 30 day average (CoinGecko's price history could not give a rate) | 7 |
| "Not measured" | 2 |

On 10 Dec I compared the 60 day fit with the rates that three issuers give. For Jito, Marinade
and BlazeStake, the difference was 0.12 points or less. The table is in `docs/SPEC.md`.

yield0r never shows an unmeasured rate as 0. It never ranks it and never offers it.

**Attribution.** Under Top yields, All rates and Your wallet, "Data by CoinGecko API" links to
CoinGecko. It shows in every state, also during loading and after an error. All rates also has
"Pool data by GeckoTerminal". These are text links, as CoinGecko's attribution guide asks.
yield0r does not show its own scores or labels as CoinGecko data.

## How Solana is used

<p align="center">
  <img src="docs/readme/button.png" width="192" alt="A determined wojak who pushes a big red button">
  <br><i>one approval needed to maxx. ezpz</i>
</p>

### Protocols

From the live site on 11 Dec 2026 (`/api/yields` and `/api/lps`):

| Protocol | What yield0r does |
|---|---|
| **Jupiter Lend** | Maxx in and out. 8 coins: USDC, USDT, USDG, USDGO, USDS, JupUSD, EURC, SOL. |
| **Kamino Lend** | Maxx in and out. 12 coins: USDC, USDT, USDG, PYUSD, SOL, JitoSOL, mSOL, JupSOL, vSOL, hSOL, cbBTC, xBTC. |
| **Jupiter** (swap) | Every swap in a maxx. A staking coin is bought and sold through Jupiter's swap. |
| **Staking coins** | Maxx in and out. 11 coins: JitoSOL (Jito), mSOL (Marinade), JupSOL (Jupiter), INF (Infinity), hSOL (Helius), dSOL (Drift), bSOL (BlazeStake), BNSOL (Binance), bbSOL (BybitSOL), vSOL (The Vault), dfdvSOL (DeFi Development Corp). |
| **Raydium** standard pools (AMM v4) | Maxx in and out. 3 pools on the list: SOL/USDC, SOL/USDT, stSOL/USDC. |
| **Other staking coins** | Shown, with **Go to Jupiter** (a swap from SOL into the coin). 8 coins: hyloSOL (Hylo), PSOL (Phantom), BGSOL (Bitget), bonkSOL, JSOL (JPool), gtSOL (Gate Wrapped SOL), stSOL (Lido), MXSOL (Mexc). Jupiter's swap page does not name MXSOL, so MXSOL links to its CoinGecko page. |
| **Orca** | Shown. 27 pools: 26 with **Go to Orca**, 1 with **Go to GeckoTerminal**. |
| **Meteora** | Shown, with **Go to Meteora**. 21 pools. |
| **Raydium CLMM** | Shown, with **Go to Raydium**. 9 pools. |
| **PancakeSwap v3** | Shown, with **Go to PancakeSwap**. 5 pools. |
| **Byreal**, **PumpSwap** | Shown, with **Go to GeckoTerminal**. 2 Byreal pools, 1 PumpSwap pool. |
| More lending and staking places from DefiLlama | Shown. 15 rows. 10 are more Kamino Lend and Jupiter Lend markets. The others are Onre, Jagpool Staked Sol, Stkesol By Sol Strategies, Sentora Curator and Phase Delegation. Each row links to its own app, or to DefiLlama when yield0r has no checked app link. |

The pool counts change during the day, because yield0r lists only pools over $100,000.

### What yield0r does on Solana

- **It reads mainnet.** A Solana RPC on the server gives the SOL and token balances of a wallet.
  This includes Token and Token-2022 coins. The public APIs of Jupiter Lend and Kamino give its
  deposits there.
- **It builds real transactions.** A maxx is one version 0 transaction if it fits in 1,232 bytes.
  If not, it is two or three. Address lookup tables make the transactions smaller.
- **It tests every plan on mainnet** with Solana's simulation before it shows the plan. If the
  test fails, the plan shows the cause in one sentence. You cannot sign it.
- **It guards each transaction.** Each instruction must call a program on a short allowlist. The
  wallet must be the only signer and the fee payer. yield0r refuses a token transfer or an approval.
  0.02 SOL always stays in the wallet for fees.
- **Your wallet signs** all of the transactions of a maxx with one approval (`signAllTransactions`,
  Wallet Standard). The server sends them in sequence. It tells you when each one lands, with a
  Solscan link. The server never signs.
- **Phones.** Some phone browsers have no wallet. There, use **Open in Phantom**, **Open in
  Solflare** or **Open in Backpack**. yield0r then opens in the browser inside that wallet.

How I checked it: on 10 Dec 2026, a run on the live site tested 195 routes on mainnet. 192
passed: 95 in one transaction, 79 in two and 18 in three. The median cost was 0.05% of the
amount. Nothing was signed or sent.

## Numbers and risk

<p align="center">
  <img src="docs/readme/squint.png" width="192" alt="A suspicious wojak who looks at a chart through a magnifying glass">
  <br><i>a rate far above its 30 day mean? let me see your source</i>
</p>

The track asks if the numbers are correct and if the risk is controlled. This is what yield0r does:

- **Each rate shows its source and its time.** Lending rates come from the lender's own API.
  Staking rates come from CoinGecko history or DefiLlama. Pool rates use the exchange's gross fees for the last 24 hours.
  If the daily figure is missing, the list can use seven days of fees instead. The pool option
  in **Your wallet** needs the daily figure.
- **Unknown is never 0.** A missing number shows "Not measured" or "Not reported". It goes to the
  bottom of the list.
- **The server finds the risk of each place.** It looks at:
  - the share of the rate that is rewards,
  - a rate far above its 30 day mean,
  - the money in the place,
  - the lowest price of a stablecoin,
  - the fall of a staking coin against SOL,
  - the money in the trading pools of the coin.
- **yield0r never offers a place with a danger flag.** That place is never a suggestion. It is not
  in Top yields, and it is never the best rate. The limits are yield0r's own (`docs/SPEC.md`).

## Limits

<p align="center">
  <img src="docs/readme/hardhat.png" width="192" alt="A wojak in a yellow hard hat with a wrench, next to a work barrier">
  <br><i>concentrated pools: under construction</i>
</p>

yield0r cannot do these things yet:

- Put money into concentrated pools (Orca, Raydium CLMM, Meteora DLMM). These need a price range.
- Put money into Kamino vaults.
- Borrow, or use leverage.
- Claim rewards.
- Rebalance automatically.

## Layout

| Path | What is in it |
|---|---|
| `src/lib/server` | Rates, prices, risk, wallets, pools |
| `src/lib/server/move` | The maxx engine |
| `src/components`, `src/app` | The interface |
| `src/app/api` | The JSON routes: yields, portfolio, lps, pool history, move plan, move send, move status |
| `docs/SPEC.md` | Every rule, and what I checked against each source, with dates |
| `docs/DESIGN.md` | The 1997 look. `tools/lint-design.py` checks it. |
| `docs/POOL-MOVES.md` | Maxxes into and out of Raydium pools |
| `tools/pixels` | Every picture, made by code. `tools/pixels/readme.py` makes the logo, the banner and the pictures in this README. |

Rates can change at any time. yield0r is not responsible for any losses and does not give financial advice. Proceed with caution and do your own research.
