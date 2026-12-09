# Pool moves and moves of up to three transactions

What the move engine can do since 8 Dec 2026, how it does it, and what was tested. Code is in `src/lib/server/move/`.

## What was built

1. **Up to three transactions.** `split()` in `pack.ts` packs the groups (leave, swap, enter, add, remove), in order, into as few transactions as fit, at most three (`MAX_TXS`), each at most 1,232 bytes. A group is never cut. Among packings with the same count the first transaction takes as many groups as fit, so an old two transaction move still splits right before its deposit. The wallet approves once.
2. **`waitsAs`** on every plan: one entry per transaction, finishing "Your money is ...", for the case where that transaction landed and the next did not. The last entry is where the move ends. Each builder records where the money is after each group (`Built.after`); `planParts.ts` picks the last group of each transaction.
3. **`outUsd`** on every plan: what arrives at market prices, null when a price is missing. A pool share is priced through each side of the pool.
4. **Into a Raydium standard pool** (`poolInto.ts`), from the wallet, Jupiter Lend, Kamino Lend or a staking coin.
5. **Out of a Raydium standard pool** (`poolOut.ts`): both coins to the wallet (`exitBoth`), or swapped into one coin and put into the wallet, a staking coin, Jupiter Lend or Kamino Lend.
6. Guard, relay and costs know the pool program.

## Instruction layouts

Source for both: `raydium-sdk-V2` master, `src/raydium/liquidity/layout.ts` (`addLiquidityLayout`, `removeLiquidityLayout`) and `src/raydium/liquidity/instruction.ts` (`makeAddLiquidityInstruction`, `removeLiquidityInstruction`), read 8 Dec 2026. In that SDK an account is writable unless it says otherwise (`accountMeta` in `src/common/pubKey.ts`). The program is `RAYDIUM_AMM_V4`, imported from `src/lib/server/lp-fees.ts`. Built by hand in `raydium.ts` with `@solana/web3.js`.

**Add liquidity**, 33 bytes: u8 tag 3, u64 little endian max of coin A, u64 max of coin B, u64 fixed side (0 means coin A is taken exactly, 1 means coin B), u64 least of the other coin.
Accounts: token program (read), pool id (write), authority (read), open orders (read), target orders (write), LP mint (write), vault A (write), vault B (write), market id (read), user coin A account (write), user coin B account (write), user LP account (write), wallet (signer, read), market event queue (read).

**Remove liquidity**, 25 bytes: u8 tag 4, u64 LP amount, u64 least of coin A, u64 least of coin B.
Accounts: token program (read), pool id (write), authority (read), open orders (write), target orders (write), LP mint (write), vault A (write), vault B (write), pool id again (write), pool id again (write), market program (read), market id (write), market base vault (write), market quote vault (write), market authority (read), user LP account (write), user coin A account (write), user coin B account (write), wallet (signer, read), market event queue (write), market bids (write), market asks (write).

`test/move-raydium.test.ts` checks both byte for byte (expected bytes worked out separately with Python's `struct.pack`) and account for account against `test/fixtures/raydium-pool-keys.json`.

The pool state layout (`liquidityStateV4Layout` in the same `layout.ts`) puts nine public keys from byte 336: base vault, quote vault, base mint, quote mint, LP mint, open orders, market id, market program, target orders. `raydiumPool.ts` reads them from the pool account on chain and requires each to equal what Raydium's key API gave. Checked against the SOL/USDC pool on 8 Dec 2026, saved as `test/fixtures/raydium-pool-state.json`.

## Rules

**Admission** (`admissionProblem` in `raydiumPool.ts`), each refusal a plain sentence:
- Raydium's `type` is Standard: "yield0r only moves money into and out of Raydium standard pools, and this is not one."
- `programId` from both APIs equals the AMM v4 program: "This pool runs on a Raydium program yield0r does not build for yet."
- `pooltype` has no StablePool: "This is a Raydium stable pool, which yield0r does not build for yet."
- The pool account's owner on chain is that program: "The pool account on Solana is not owned by Raydium's standard pool program."
- Both coins are in the registry: "This pool holds a coin yield0r does not track (X)."
- Both coins use the classic token program: "This pool holds X under the newer token program, which yield0r does not build for in pools."
- `mintLp.address` equals the move's coin: "The pool share coin named in the move is not this pool's."
- Both APIs give the same LP coin: "Raydium gave two different share coins for this pool."
- The accounts on chain match the key API: "Raydium's list of pool accounts does not match the pool on Solana."
- Reserves and supply above 0: "This pool is empty."
- Unknown pool: "Raydium does not know this pool."

**Price check** (`priceCheck` in `poolMath.ts`): the pool's price (reserve B over reserve A) must be within 1% of the market ratio from `getPricesUsd`. "This pool's price is X% away from the market price, so adding to it now would lose money." With a price missing: "A market price for A or B is missing, so yield0r cannot check this pool's price and will not add to it."

**Into a pool, source coin is a pool coin.** Swap half through Jupiter into the other coin. The swapped coin is the exact side at its guaranteed least (`otherAmountThreshold`); the partner's max is what is left of the source coin; the partner's least is the amount needed at the pool ratio less the request's slippage. If the partner needed plus 0.5% does not fit, the swap is resized once (`resizeSwap`), and if it still does not fit: "The swap into X would not leave enough Y to add at the pool's ratio, so the move was not built."

**Into a pool, source coin is neither.** Two swaps, half into each. The exact side is the one whose least, at the pool ratio, needs no more of the other than the other's least (`fitTwoSides`). If the groups do not fit in three transactions: "Moving X into this pool takes more steps than one approval can hold. Move it to A or B first."

**Into a pool, always.** Opens the wallet's accounts for both coins and the LP coin if missing, wraps the SOL side from native SOL, adds, and closes the wrapped SOL account so what the pool did not take comes back as plain SOL. Expected LP is the exact side over its reserve times `lpAmount`. `outAmountMin` is expected LP less the slippage; the program itself has no floor on shares, so this is our estimate. `plan.lp` carries the two amounts the pool is expected to take; `plan.leftover` lists what stays in the wallet. Value check: "At market prices this move puts in $X and gets a pool share worth $Y, which loses too much, so it was not built." when the share is under 98% of the USD in.

**Out of a pool.** `resolveAmount` reads the LP coin in the wallet's standard account. The least of each coin is its share of the reserves less the slippage. `exitBoth: true` needs `to` to be coin A in the wallet, else "Taking both coins out as they are needs the destination to be A in your wallet."; with `exitBoth` on any other move: "Taking both coins out as they are only applies to a move out of a pool." Otherwise each coin that is not the destination coin is swapped into it at its least, and the total least is deposited or stays in the wallet. Too small a share: "That share of the pool is too small to take out." Pool to pool: "Moving from one pool straight into another is not built yet. Take it out to your wallet first."

**Labels.** "Add 0.016614 SOL and 0.993832 USDC to the SOL/USDC pool on Raydium", "Take 0.007948 SOL and 0.475476 USDC out of the SOL/USDC pool on Raydium". `PROTOCOL_NAME['raydium-lp']` is "a Raydium pool".

**Guard** (`guardRaydium.ts`). The AMM v4 program is on `ALLOWED_PROGRAMS` with its own use check: tag 3 with 33 bytes or tag 4 with 25 bytes, the exact account count, the classic token program in slot 0, the wallet signing in the owner slot, the LP account slot the wallet's own associated account for the LP mint named in the instruction, and both coin slots the wallet's own associated account for a registry coin. A foreign account in each slot is tested in `test/move-guard-pool.test.ts`.

**Relay.** `send.ts` counts a transaction calling the AMM v4 program as a move.

**Costs.** For pool moves the swap loss is the USD in less the USD out less the USD of the leftover, each priced through the coins themselves (a pool share through each side of the pool). See "Differences" below.

**Packing detail.** `dropNoopOpens` keeps an "open if missing" for an account an earlier step closes (Jupiter's swap closes the wrapped SOL account, then the add opens it again).

## Simulated on mainnet, 8 Dec 2026 (nothing signed or sent)

`LIVE=1 Y0R_WALLETS=... vitest run test/live/move-pool.live.test.ts`, wallets read at run time:

| Move | Transactions, bytes | Units (first) | In | Out expected (least) | USD in, out |
|---|---|---|---|---|---|
| Jupiter Lend USDC to JitoSOL | 1: 1,195 | 240,267 | 5 USDC | 0.063636 (0.063318) JitoSOL | 5.00, 5.00 |
| Wallet USDC into SOL/USDC | 1: 931 | 146,389 | 2 USDC | 0.010414 (0.010361) LP | 2.00, 1.99 |
| SOL/USDC out, both coins | 1: 839 | 66,007 | 0.005 LP | 0.007947 SOL and 0.475 USDC least | 0.956, 0.956 |
| SOL/USDC out to Jupiter Lend USDC | 2: 1,113 and 778 | 132,582 | 0.005 LP | 0.953 (0.948) USDC | 0.956, 0.948 |
| Jupiter Lend USDC into SOL/USDC | 2: 801 and 1,131 | 55,668 | 5 USDC | 0.026032 (0.025902) LP | 5.00, 4.98 |
| Wallet USDS into SOL/USDC (two swaps) | 2: 907 and 679 | 154,575 | 2 USDS | 0.010410 (0.010358) LP | 2.00, 1.99 |

A second transaction cannot be simulated before the first lands, so only the first of each was run. Packing changes from run to run with Jupiter's route.

## Differences from the brief

- Swap loss for pool moves subtracts the leftover too, because that money stays in the wallet. The brief says USD in less USD out. One line in `poolSwapLoss` (`costs.ts`) to change.
- Lending USDC to JitoSOL fitted in one transaction on every live run today, so the three transaction split was not seen live on that move; it is covered by `test/move-pack.test.ts`.

## Review changes, 8 Dec 2026

Made after the build, each from something seen on mainnet in a test run. Nothing was signed or sent.

**Reserves come from Solana, not from Raydium's API.** `loadPool` reads the pool account and its two vaults in one call. A reserve is the vault balance less what the pool owes Raydium (`baseNeedTakePnl`, `quoteNeedTakePnl`, the 25th and 26th u64 of the pool state), and the share count is `lpReserve` (the u64 after the twelve public keys), all from `liquidityStateV4Layout` in raydium-sdk-V2. Raydium's fees page (docs.raydium.io/products/amm-v4/fees) says the owed fees sit in the vaults but are left out of the reserves the pool trades on. Checked by simulating a removal of 100 shares from the SOL/USDC pool: this sum matched what arrived to 0.0001% on both coins. Raydium's API figures (`mintAmountA`, `mintAmountB`, `lpAmount`) were 0.05% off on the same run, and the LP mint's own supply was 0.014% off. The API figures now only serve as a cross check: when any of the three is more than 0.5% from the chain's, the move is refused with "Raydium's figures for this pool do not match what Solana holds right now, so the move was not built. Try again in a minute." A vault that is not a classic token account of the pool's coin held by the pool's authority is refused with "The pool's balances on Solana could not be read, so the move was not built."

**Rent is not shown for a large pool move.** Rent is worked out as the SOL the wallet lost beyond the fee and the SOL the move itself sent or brought. A pool pays or takes SOL at whatever it holds when the transaction runs, so that figure is an estimate. A test run taking 7,724 SOL out of the pool showed 4.39 SOL as "locked as rent", which it was not. `rentMeasurable` in `planParts.ts` now leaves rent unmeasured for a pool move whose SOL estimate, at 0.02% drift, could hide a quarter of one token account's deposit (0.0005 SOL), which is a move of more than about 2.5 SOL through the pool. The plan then says rent was not measured.

**The warning for more than one transaction says where the money really waits.** The packing can now cut after a withdrawal. A two transaction move from Jupiter Lend USDC to JitoSOL said the money would wait "as JitoSOL" when it would wait as USDC. Every such warning now uses `waitsAs`, for pool moves and for all others.

**A resized swap stops 0.1% short of the exact fit** (`RESIZE_SLACK_BPS`). The resize sum lands exactly on the limit, and a second quote is never quite in line with the first: 0.05 SOL into the SOL/USDC pool was refused until this was added.

**Fee split, read from the three pools on 8 Dec 2026:** swap fee 25 / 10,000 and Raydium's part 12 / 100 of it, as the fees page says. So of the 0.25% a trade pays, 0.22% stays in the pool for its depositors. The fee yield yield0r shows is the whole pool's gross fees over its size and does not take this off.

## Simulated by the integrator, 8 Dec 2026 (nothing signed or sent)

Beyond the six cases of `test/live/move-pool.live.test.ts`, through `POST /api/move/plan` on the dev server with public wallets found at run time:

| Move | Result |
|---|---|
| Jupiter Lend USDC, all of about 28,519, into the SOL/USDC pool | 2 transactions (801 and 1,219 bytes), first one simulated, share worth $28,349, about 1.19 SOL and 85 USDC left in the wallet |
| Jupiter Lend USDC, all of it, to JitoSOL | 2 transactions, first one simulated |
| Jupiter Lend USDC, all of it, to SOL on Kamino Lend | 3 transactions (801, 804, 866 bytes), first one simulated |
| Wallet SOL 0.05 into the SOL/USDC pool | 1 transaction (951 bytes), simulated |
| Wallet USDC 2 into the SOL/USDT pool (two swaps) | 2 transactions, first one simulated |
| Wallet USDC 2 into the stSOL/USDC pool | 1 transaction (1,047 bytes), simulated |
| Wallet JitoSOL 0.01 into the SOL/USDC pool (two swaps) | 2 transactions, first one simulated |
| Pool share 0.005 out to SOL in the wallet | 2 transactions, first one simulated |
| Pool share 0.005 out to JitoSOL | 3 transactions, first one simulated |
| Pool share, all 4,838, out as both coins | 1 transaction (839 bytes), simulated |

Only the first transaction of a plan can be simulated: the later ones need the first to have landed.


## Swap retries, 10 Dec 2026

Of 201 routes tried on mainnet by simulation on 10 Dec 2026, 194 passed. Three failures went away on a second try, so `buildPlan` now makes that try itself. The logic is in `swapRetry.ts`; `plan.ts` calls it.

**When.** After an attempt whose first transaction ran and failed, when the move has a swap. The log tail decides:
- Jupiter's own slippage error (`0x1771` or `SlippageToleranceExceeded`): try once more with a fresh quote, nothing left out.
- A program Jupiter called failed (a `Program <id> failed` line for an id other than Jupiter's swap program, before Jupiter's own failed line): look the id up in Jupiter's program id to label list and quote again with that label in `excludeDexes`. An id not in the list gives one more try with nothing left out.
- Anything else is not retried here: the wallet short of SOL or of the coin, a unit limit, a refusal, and Kamino's "not a recent slot", which has its own retry.

**Limits.** At most 3 attempts in all, and none started once 25 seconds have passed since the request began (the route's limit is 60). Labels add up across attempts. A try with nothing new left out happens once at most. When every attempt fails, the plan returned is the last one. The user is not told about retries.

**Jupiter facts, observed 10 Dec 2026.**
- `GET https://lite-api.jup.ag/swap/v1/quote?...&excludeDexes=<label>,<label>` takes labels separated by commas. Two at once work. A label Jupiter does not know is ignored without an error. `getQuote` leaves the parameter out when the list is empty. `BuildInput.excludeDexes` carries the list to every quote: `build.ts`, and `jupSwap` in `poolParts.ts` for moves into and out of a pool.
- `GET https://lite-api.jup.ag/swap/v1/program-id-to-label` returns one object, program id to label, 106 entries. It is fetched only when a retry needs it and kept in memory for 24 hours. If it cannot be had, the retry still happens with nothing left out.
- Each `routePlan[i].swapInfo` of a quote has `label` and `ammKey`.
- The BNSOL failure: wallet USDC 5 to BNSOL staking failed 4 of 4 tries. Jupiter's route ended in "VaultLiquidUnstake" (program 2rU1oCHtQ7WJUvy15tKtFvxdYNNSc3id7AzUcjeFSddo), which failed its own slippage check (Anchor error 6029, `0x178d`) on the small swap. With `excludeDexes=VaultLiquidUnstake` the quote went through Sanctum and gave 0.06% less.
- Two other routes (wallet USDC to vSOL on Kamino Lend, wallet SOL to USDC on Kamino Lend) failed once with Jupiter's `0x1771` and passed 3 of 3 with a fresh quote.

Samples: `test/fixtures/jup-program-id-to-label.json`, `jup-quote-usdc-bnsol.json`, `jup-quote-usdc-bnsol-excluded.json`, and the failing log tail in `jup-log-usdc-bnsol-fail.json`. Tests: `test/move-retry.test.ts`, `test/move-plan-retry.test.ts`. Live: `test/live/move-routes.live.test.ts`.

**Plainer sentences** (`plainError` in `simulate.ts`):
- `insufficient lamports A, need B` reads "The wallet is about X SOL short. The place you are moving to locks a small deposit to open its accounts, and you get it back when they close." X is B less A in SOL, rounded up to 4 places.
- An Anchor error message about slippage from a program other than Jupiter's: "A swap on this route failed its own price check. Try a different amount." This is seen only when the retries did not help.

**Too large, out of a pool.** `poolOut.ts` now sets `tooLarge`: "Moving this pool share to X takes more steps than one approval can hold. Take both coins out first, then move each." X is the destination as the plan words it, such as "PYUSD on Kamino Lend".

## Review changes, 10 Dec 2026

**The cross check against Raydium's figures no longer fails when the price moves.** The first rule asked for each reserve read from Solana to be within 0.5% of Raydium's API figure. Raydium's figures are up to a minute old, and a trade moves one reserve up and the other down. On 10 Dec 2026 SOL moved 1.4% in four minutes (GeckoTerminal minute candles for the SOL/USDC pool), each reserve sat about 0.7% from Raydium's figure, and 21 of 21 moves out of the pool were refused over about three minutes with "Raydium's figures for this pool do not match what Solana holds right now". `reservesAgree` in `raydiumPool.ts` now checks what trades do not change: the share count, and the pool's size as the root of reserve A times reserve B, each within 0.5%. Each reserve alone only has to be within 5%. Over 14 readings the same hour, one reserve was up to 0.13% from Raydium's figure and the root of the product 0.0003%. Amounts are still worked out from Solana alone.

**A pool share is not offered another pool.** One pool straight into another is not built, so "Where to?" no longer lists pools for a pool share. The server still refuses such a request with its sentence.
