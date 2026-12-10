# yield0r

Find where your Solana coins earn more, and maxx them there with one wallet approval.

**Live app: https://yield0r.vercel.app** · every screen state on sample data: https://yield0r.vercel.app/lab

Long Tail hackathon (CoinGecko API x Superteam), **Trading and Financial Markets** track.

| | |
|---|---|
| ![Home: best rate right now and your wallet](docs/screenshots/1-home.png) | ![All rates: every lending, staking and pool rate, with Maxx here or a link to where you can do it](docs/screenshots/2-all-rates.png) |
| ![A maxx plan for staked JitoSOL, sample data](docs/screenshots/3-maxx-plan-sample.png) | ![A finished maxx, sample data](docs/screenshots/4-maxx-done-sample.png) |

Live site on 11 Dec 2026 (top). Sample states from `/lab` (bottom): no real wallet has signed a maxx yet.

## What it does

Most Solana holders leave yield on the table: USDC sitting idle, or a staking coin that earns less
than the one next to it. Checking every lender, staking coin and pool by hand takes an afternoon,
and moving between them takes three or four transactions in three apps.

yield0r does it in one place:

1. **Read a wallet.** Paste any address, or connect Phantom, Solflare or Backpack. It shows each
   coin, what it earns where it sits, and what the whole wallet earns in a year.
2. **Show where the same kind of coin earns more.** A stablecoin is only offered stablecoin places,
   SOL and staking coins only SOL places, so a maxx never changes what you are exposed to. Up to
   three better places per coin. All rates lists everything side by side: on 11 Dec 2026, 54
   lending and staking places and 67 liquidity pools.
3. **Build the maxx.** Take it out, swap if the coin changes, put it in: one to three Solana
   transactions, test run on mainnet first, signed in one approval by the user's own wallet.

The strongest case is **restaking**: moving an already staked coin (JitoSOL, say) to a staking coin
or lender that pays more, without going through SOL by hand.

yield0r never holds money, never sees keys and takes no fee. The server builds unsigned
transactions; the wallet signs. A place yield0r cannot maxx into yet (concentrated liquidity
pools, some vaults and lenders) gets a "Go to" link to its own site instead.

## Built during the hackathon

The repository starts on 3 Dec 2026 (first commit `9e5ef55`). All of the code was written from then.

| Date | What shipped |
|---|---|
| 3 Dec | Rates, wallet view, maxx plans with mainnet test runs, the 1997 interface |
| 7 Dec | Liquidity pools, Top yields, filters on All rates, CoinGecko credit under every window |
| 8 Dec | Maxx between any lender, staking coin or Raydium standard pool, in up to three transactions; CoinGecko's "Liquid Staked SOL" category coins; tooltips |
| 9 Dec | Amount box for partial maxxes; pool fee yield from the last 24 hours |
| 10 Dec | Retry for swaps that fail for a passing reason; staking rates over 60 days; DefiLlama fill for staking rates CoinGecko cannot measure |
| 11 Dec | Rows yield0r cannot maxx into link to the place that can |

## Try it

1. Open https://yield0r.vercel.app. Top yields and All rates fill in within a few seconds; pool
   rows arrive last.
2. Paste any Solana address in **Your wallet** and press **Look at this wallet**. A pasted address
   gets **Practice run** plans: the full plan with its mainnet test run, but nothing can be signed.
3. To maxx for real, connect a wallet that holds a coin yield0r tracks (USDC, SOL, JitoSOL, mSOL
   and others), press **Maxx it**, read the plan and approve once in the wallet.
4. `/lab` shows every state (planning, sending, done, failed, rejected) on labelled sample data.

## Run it locally

Needs Node 24 (tested on v24.22.1).

```bash
git clone https://github.com/liewjiajun/yield0r && cd yield0r
npm ci
cp .env.example .env.local      # optional, see below
npm run dev                     # http://localhost:3000
```

`.env.example` lists three settings, all optional:

| Setting | What for |
|---|---|
| `COINGECKO_API_KEY` | A CoinGecko key (Demo, Analyst or Pro). Hackathon builders can claim a free Analyst key. |
| `COINGECKO_PLAN` | `demo` or `pro`. Leave empty and yield0r works it out with one call. |
| `SOLANA_RPC_URL` | A private Solana RPC. The public one refuses bursts, so use your own for real maxxes. |

Without a key it still runs on CoinGecko's and GeckoTerminal's public endpoints. In a fresh clone
with no key on 11 Dec 2026, the first `/api/yields` call answered in 7.5 s with all 54 places and
15 of 19 staking rates; the rest fill in on later calls. Only the value of a wallet's untracked
coins needs a key (`/onchain/wallets`), and shows as unknown without one.

Checks:

```bash
npm test                        # unit tests on saved API answers in test/fixtures (564 on 11 Dec)
npm run typecheck               # generates Next.js route types, then tsc
npm run lint
python3 tools/lint-design.py    # the design rules in docs/DESIGN.md (needs Pillow)
LIVE=1 npx vitest run test/live # against the real sources; test runs only, nothing is signed or sent
```

Keys stay on the server. The browser never receives one, and no key is in this repository or its history.

## How CoinGecko API is used

CoinGecko is the core data source. Without it there would be no measured staking rates, no dollar
values, no coin risk checks and no pool list. Every call runs on the server (`src/lib/server/coingecko.ts`,
`geckoterminal.ts`). A Pro or Analyst key goes to `pro-api.coingecko.com` with `x-cg-pro-api-key`,
a Demo key to `api.coingecko.com` with `x-cg-demo-api-key`; with no key the public endpoints are used.

| Endpoint | What yield0r does with it |
|---|---|
| `/coins/{id}/market_chart?days=60` | **Measures staking rates.** A staking coin is worth a little more SOL every day. yield0r divides the coin's hourly price by SOL's, takes each day's median and fits the yearly growth. It shows the rate only when the fit is clean (r2 at least 0.90), lands between 4% and 11%, and the coin's newest price is within 48 hours of SOL's. |
| same history | **Risk checks**: a stablecoin's lowest price in the last 30 days, and a staking coin's deepest fall against SOL. A place at the danger level is never offered. |
| `/simple/price` | **Dollar values** of every holding, rate and cost. A price older than 6 hours is not used. |
| `/coins/markets?category=liquid-staked-sol` with `/coins/list?include_platform=true` | **Which staking coins are listed**: every coin in CoinGecko's "Liquid Staked SOL" category worth at least $5M, with its Solana mint (`tools/add-cg-lsts.py`). |
| `/onchain/wallets/{address}/balances?networks=solana` | **The value of a wallet's other coins**, the ones yield0r does not track. |
| `/onchain/networks/solana/tokens/{mint}/pools` | **How easily a coin can be sold**: the money in its trading pools. A pool counts only when it is over a week old and both coins are on yield0r's list, because on 1 Dec 2026 a day old pool claimed $2.3 billion against SOL. |
| `/onchain/networks/solana/tokens/{mint}/pools?page=` | **The 67 liquidity pools in All rates** (Orca, Raydium, Meteora, PancakeSwap and others): pair, size, 24 hour volume. Pools under $100,000 or 7 days old or younger are left out. |
| `/onchain/networks/solana/tokens/{mint}/info` | Whether the issuer can freeze the coin, and how much the ten largest wallets hold. |
| `/onchain/simple/networks/solana/token_price/{mints}` | A price for a coin CoinGecko has no id for. |

With no key, the `/onchain` calls go to GeckoTerminal's public API (`api.geckoterminal.com/api/v2`), CoinGecko's own on-chain API.

On the live site on 11 Dec 2026, CoinGecko's history measured 10 of the 19 staking coins. Against
what the issuers publish themselves on 10 Dec, the 60 day fit was within 0.12 points for Jito,
Marinade and SolBlaze (table in `docs/SPEC.md`). For 7 coins CoinGecko's history was too thin or
too noisy, so those show DefiLlama's 30 day average, labelled as such. 2 show "Not measured". An
unmeasured rate is never shown as 0, never ranked and never offered.

**Attribution.** "Data by CoinGecko API" links to CoinGecko under Top yields, All rates and Your
wallet, in every state including loading and errors, and All rates adds "Pool data by
GeckoTerminal". These are text links, following CoinGecko's attribution guide. Scores and labels
yield0r works out itself are not presented as CoinGecko fields.

Other sources fill what CoinGecko does not cover: Jupiter Lend and Kamino Lend for their own
lending rates and deposit instructions, DefiLlama for 30 day averages and extra Solana places,
Orca, Raydium and Meteora for each pool's own 24 hour fees, and Jupiter's price API for coins with
no fresh CoinGecko price.

## How Solana is used

- **Reads mainnet.** A wallet's SOL and token balances (Token and Token-2022) come from a Solana
  RPC on the server. Its Jupiter Lend and Kamino deposits come from their public APIs.
- **Builds real transactions.** A maxx becomes one version 0 transaction when it fits in 1,232
  bytes, otherwise two or three. Instructions come from Jupiter Lend, Jupiter's swap, Kamino Lend
  and Raydium's standard pools (AMM v4), packed with address lookup tables.
- **Test runs every plan on mainnet** with Solana's simulation before showing it. A plan that
  fails shows the reason in one sentence and is never offered for signing.
- **Guards.** Every instruction must call a program on a short allowlist, the wallet must be the
  only signer and the fee payer, and a token transfer or approval is refused. 0.02 SOL always
  stays in the wallet for fees.
- **The user's wallet signs** all of a maxx's transactions in one approval
  (`signAllTransactions`, Wallet Standard). The server relays them in order and reports when each
  lands, with a Solscan link. It never signs.
- **Phones.** On a phone with no wallet in the browser, "Open in Phantom", "Open in Solflare" or
  "Open in Backpack" opens yield0r inside that wallet's own browser.

How it was checked: on 10 Dec 2026 a run over the live site test ran 195 routes on mainnet: 192 passed (95 in one
transaction, 79 in two, 18 in three), median cost 0.05% of the amount. Nothing was signed or sent.

## Numbers and risk

The track asks whether the numbers are right and the risk handled. What yield0r does about it:

- **Every rate names its source and time.** Lending rates come from the lender's own API, staking
  rates from CoinGecko history or DefiLlama, pool rates from the exchange's own 24 hour fees.
- **Unknown is never 0.** A missing number reads "Not measured" or "Not reported" and sorts last.
- **Cross checked against the source.** On 9 Dec our fee yield for Raydium's SOL/USDC pool read
  19.65% while Raydium's own page said 19.64%, in the same minute.
- **Risk is worked out for every place** on the server: rewards share of the rate, a rate far
  above its 30 day mean, money deposited, a stablecoin's lowest price, a staking coin's fall
  against SOL, money in trading pools. A place with a danger level is never suggested, never in
  Top yields and never the headline rate. The thresholds are yield0r's own (`docs/SPEC.md`).
- **Prices that disagree are caught.** On 10 Dec GeckoTerminal priced dSOL at $68.05 while
  Jupiter said $76.22 and a real swap gave $76.0. Jupiter now comes before GeckoTerminal, and a
  plan's coin amounts always come from the swap quote itself.

## Limits

- **No real wallet has signed a yield0r maxx yet.** Every maxx so far was built and test run on
  mainnet, which signs and sends nothing. Connecting and signing are wired but untested with real money.
- Pool rates are the whole pool's trading fees over its size, the figure the exchanges themselves
  show. It is not what one position earns: a concentrated position earns only while the price is
  in its range.
- Not built: deposits into concentrated pools (Orca, Raydium CLMM, Meteora DLMM, which need a
  price range), Kamino vaults, borrowing and leverage, claiming rewards, automatic rebalancing.

## Layout

- `src/lib/server`: rates, prices, risk, wallets, pools. `src/lib/server/move`: the maxx engine.
- `src/components`, `src/app`: the interface. `src/app/api`: the five JSON routes.
- `docs/SPEC.md`: every rule, and what was checked against each source, with dates.
- `docs/DESIGN.md`: the 1997 look, checked by `tools/lint-design.py`. `docs/POOL-MOVES.md`: Raydium pool maxxes.
- `tools/pixels`: every picture, drawn by code.

Rates change. A higher rate usually means more risk. This is not financial advice. yield0r is not
responsible for losses. Do your own research.
