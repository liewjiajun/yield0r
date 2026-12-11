# Logos

Every wallet and coin mark on yield0r is a file on this site. Nothing is loaded from another server
when a visitor opens a page, so no visitor address or wallet leaves the browser for a logo.

- Wallets: `public/logos/wallets/{phantom,solflare,backpack}.png`
- Coins: `public/logos/tokens/<exact mint>.png`, one per mint in `src/lib/client/token-logo-mints.json`
- Code that picks a file: `src/lib/client/logos.ts`. Coins match by exact mint, never by symbol.

All 34 coins in `src/lib/registry.json` and all 3 wallets have a logo. Nothing is missing.

## Rules we kept

1. **Mint first.** A coin logo is taken only from a source keyed by that exact mint: the mint's own
   on-chain metadata (Metaplex or Token-2022), a list keyed by mint address, or Jupiter's verified
   token data for that mint. Never by ticker.
2. **The issuer's own image wins.** When the on-chain metadata points at an image, that is the logo.
   Other sources were used only when the issuer's link is dead, and then only when they agree.
3. **Cross-checked by eye.** Each file was compared with Jupiter's verified icon and CoinGecko's image
   for the same mint (both read in December 2026). Where they differ it is noted below.
4. **Not redrawn.** Each image is fitted into a 64x64 transparent square: aspect ratio kept, alpha
   kept, no stretch, no recolour. Images with a colour profile are converted to sRGB. The UI shows
   each at a fixed size beside its name without changing the aspect ratio.
5. **Pinned.** `tools/logos/sources.json` holds the source address and sha256 of every file.
   `tools/logos/build.py` refuses a file whose hash changed, so a swapped logo cannot slip in.

Rebuild: `python3 tools/logos/build.py` (Pillow and `rsvg-convert` needed). It writes the PNGs and
`token-logo-mints.json`, and removes any token PNG that is not in `sources.json`.

## Wallets

All three come from the official Solana wallet adapter packages (`@solana/wallet-adapter-*`,
published to npm by `solana-devs`, source in the anza-xyz/wallet-adapter repository). The icon is
the inline image in `lib/esm/adapter.js`, the same one the wallet hands to dapps. Each tarball
matched its npm `sha512` integrity before it was read.

| File | Package | Icon | Checked against |
|---|---|---|---|
| phantom.png | @solana/wallet-adapter-phantom 0.9.30 | SVG, purple tile and ghost | phantom.com apple touch icon: same ghost, same purple |
| solflare.png | @solana/wallet-adapter-solflare 0.6.34 | SVG, yellow tile and S | solflare.com apple touch icon: the same image |
| backpack.png | @solana/wallet-adapter-backpack 0.1.14 | 128px PNG, red backpack | backpack.app /icon/128x128.png: same red mark |

The Backpack package is marked "no longer supported" on npm because Backpack now connects through
Wallet Standard. Its mark is unchanged: the backpack.app site icon is the same red backpack.

## Coins

Columns: where the image came from, and why we trust that it belongs to this exact mint.
"On-chain URI" means the address in the mint's own metadata account, read from mainnet on
3 December 2026. The Metaplex account's mint field matched the registry mint in every case. Hash is
the first 12 characters of the sha256 of the source file.

| Coin | Mint | Source | Mint check | Hash |
|---|---|---|---|---|
| SOL (native) | So11111111111111111111111111111111111111112 | solana-labs token-list, `assets/mainnet/So111...112/logo.png` | Folder named by mint. On-chain metadata has no URI. Jupiter verified icon is the same mark | 943c48e760ec |
| cbBTC | cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij | Image in the on-chain metadata JSON (IPFS `QmZ7L8yd...`, read via Pinata gateway) | On-chain URI. Matches Jupiter and CoinGecko | d43e85e73b77 |
| EURC | HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr | `circle.com/eurc-icon`, named in the metadata JSON in Circle's `centre-ecosystem` repo | On-chain URI (Circle). Matches Jupiter and CoinGecko | 021b08c57fdc |
| fBTC | 3orqhCKM5admbcHkHQhRAEKbXhUT5VPgsQqz7fBa6QdF | Image in the on-chain metadata JSON (IPFS `bafybeics...`) | On-chain URI. Matches Jupiter and CoinGecko. On-chain name is "FunctionBTC", the registry says "Fire Bitcoin": same mint, same mark | a9ad551d3322 |
| xBTC | CtzPWv73Sn1dMGVU3ZtLv9yWSyUAanBni19YWDaznnkn | The on-chain URI is the image itself (`static.coinall.ltd`, OKX's CDN) | On-chain URI. Matches Jupiter; CoinGecko has the same B on a round crop | b279b9731cbf |
| BNSOL | BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85 | Sanctum LST list `logo_uri` (arweave `LepI-hea...`) | Listed by mint in igneous-labs/sanctum-lst-list. On-chain URI returns 404. Matches Jupiter and CoinGecko | 669d1ea00af4 |
| bSOL | bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1 | solana-labs token-list, folder named by mint | No on-chain metadata. The Sanctum LST list points at the same file. Matches Jupiter and CoinGecko | a1f4d2ad6cb8 |
| dfdvSOL | sctmB7GPi5L2Q5G9tUSzXvhZ4YiDMEGcRov9KfArQpx | Image in the on-chain metadata JSON (DeFi Development Corp profile image on pbs.twimg.com) | On-chain URI. Sanctum LST list and Jupiter use the same image. CoinGecko shows a generic orange Solana mark instead, not used | e049ba2bc78c |
| dSOL | Dso1bDeDjCQxTrWHqUUi63oBvV7Mdm6WaobLbQ7gnPQ | `drift-public...amazonaws.com/dSOL.svg`, from Drift's on-chain metadata JSON | On-chain URI. Matches Jupiter. CoinGecko shows a plain Solana mark, not used | 3f8b6763ca76 |
| dynoSOL | DYNoyS3x5qgbccZg7RPXagm4xQzfnm5iwd9o8pMyJtdE | Image in the on-chain metadata JSON (arweave) | On-chain URI. Same file as Jupiter and the Sanctum LST list. CoinGecko does not list it | 7d36982d0632 |
| fwdSOL | cPQPBN7WubB3zyQDpzTK2ormx1BMdAym9xkrYUJsctm | Image in the on-chain metadata JSON (arweave `sCrxsrKz...`) | On-chain URI. Same file as Jupiter; GeckoTerminal has the same mark. The Sanctum list still has the mint's older name "dumSOL", not used | aa5f49c19e89 |
| hSOL | he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A | igneous-labs `lst-offchain-metadata/hSOL/hSOL.png`, from the on-chain metadata JSON | On-chain URI. Matches Jupiter. CoinGecko shows a plain Solana mark, not used | de137cba2286 |
| INF | 5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm | Image in the on-chain metadata JSON (arweave `CtPUchyf...`) | On-chain URI. Matches Jupiter and CoinGecko | abceaf7515bb |
| JitoSOL | J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn | `storage.googleapis.com/token-metadata/JitoSOL-256.png`, from the on-chain metadata JSON | On-chain URI. Matches Jupiter and CoinGecko | e20ee15a9582 |
| JupSOL | jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v | `static.jup.ag/jupSOL/icon.png`, from the on-chain metadata JSON | On-chain URI. Matches Jupiter and CoinGecko | b7acd8e90947 |
| mSOL | mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So | solana-labs token-list, folder named by mint | On-chain metadata has no URI. The Sanctum LST list points at the same file. Matches Jupiter and CoinGecko | ba4d12c86b66 |
| sctmSOL | sctmAy9zFfZznZUWxEMgGtF6PHZ3gwoiCGcfwRua1AZ | Jupiter verified token icon for this mint (`static.datapi.jup.ag/token-icons/152baed7...webp`) | On-chain metadata is Sanctum's (update authority `GRwm4EXM...`, the same as INF, fwdSOL and dfdvSOL), but its URI (`lst-metadata.sanctum.so`) returned 502 on every try. Jupiter, keyed by this mint and tagged verified, gives the Sanctum mark. The Sanctum LST list's entry for this mint points at a copy of the same image on a third party host (not used). No CoinGecko id, and GeckoTerminal has no image | 152baed7b1ae |
| vSOL | vSoLxydx6akxyMD9XEcPvGYNGq6Nn66oqVb3UkGkei7 | `thevault.finance/vsol-512.png`, from the on-chain metadata JSON | On-chain URI. Matches Jupiter and CoinGecko | ba35da703a50 |
| JupUSD | JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD | `static.jup.ag/jupUSD/icon.png`, from the on-chain metadata JSON | On-chain URI. Matches Jupiter and CoinGecko | 6adb6919b0b7 |
| PYUSD | 2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo | Image in Paxos' metadata JSON (`token-metadata.paxos.com`) | Token-2022 metadata in the mint account, update authority `2apBGMsS...` (Paxos, the same as USDG). Matches Jupiter and CoinGecko | a4905d4321eb |
| USDC | EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v | solana-labs token-list, folder named by mint | On-chain metadata has no URI. Matches Jupiter; CoinGecko has the same mark in a darker blue | 6d14601d0b11 |
| USDG | 2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH | CoinGecko image for this mint (`coin-images.coingecko.com/.../GDN_USDG_Token_200x200.png`) | Token-2022 metadata, Paxos authority. Paxos' own image is the same mark on a white square; CoinGecko's copy is the same mark with transparent corners (mean difference inside the disc 1.3 of 255), so it fits the round icons | f398f6aad2fe |
| USDGO | 72puLt71H93Z9CzHuBRTwFpL4TG3WZUhnoCC7p8gxigu | `static.anchorage-production.com/stablecoins/USDGO/icon.png`, from the issuer's metadata JSON | Token-2022 metadata in the mint account, issuer Anchorage Digital. Jupiter and CoinGecko show the same mark in a brighter green; the issuer's own file is used. Its source is 72px, so it is a little soft | 1a79de546dba |
| USDS | USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA | Image in the on-chain metadata JSON (IPFS `QmTW9HWf...`, an SVG) | On-chain URI. Matches CoinGecko. Jupiter's icon is the same IPFS file but ipfs.io refused it | ba0f7c1e3023 |
| USDT | Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB | solana-labs token-list, folder named by mint (`logo.svg`) | On-chain metadata has no URI. Matches Jupiter. CoinGecko uses the plain Tether diamond without the dark disc | ebe5e8004bc8 |

### Staking coins from CoinGecko's category

These nine came in through CoinGecko's "Liquid Staked SOL" category on 8 December 2026. Their logo is
the image CoinGecko's `/coins/markets` answer gives for the coin (the `large` size, 250x250), fitted
to 64x64 like the others. The coin was matched to its mint through CoinGecko's own
`/coins/list?include_platform=true`, so the image is keyed by CoinGecko id, and that id by mint.
Rule 1 above prefers the issuer's on-chain image; these have not been cross-checked by eye yet.

| Coin | Mint | Source | Mint check | Hash |
|---|---|---|---|---|
| PSOL | pSo1f9nQXWgXibFtKf7NWYxb5enAM4qfP6UJSiXRQfL | CoinGecko image for this coin (`coin-images.coingecko.com/coins/images/55849/large/PSOL.png`) | Coin added from CoinGecko's category; CoinGecko lists this mint as the coin's Solana address. Not yet compared by eye with the issuer's on-chain image or Jupiter's icon | 76bb10e8a77f |
| JSOL | 7Q2afV64in6N6SeZsAAB81TJzwDoD6zpqmHkzi9Dcavn | CoinGecko image for this coin (`coin-images.coingecko.com/coins/images/20664/large/jsol.png`) | Coin added from CoinGecko's category; CoinGecko lists this mint as the coin's Solana address. Not yet compared by eye with the issuer's on-chain image or Jupiter's icon | 7817e21694fb |
| bbSOL | Bybit2vBJGhPF52GBdNaQfUJ6ZpThSgHBobjWZpLPb4B | CoinGecko image for this coin (`coin-images.coingecko.com/coins/images/40095/large/400x400.png`) | Coin added from CoinGecko's category; CoinGecko lists this mint as the coin's Solana address. Not yet compared by eye with the issuer's on-chain image or Jupiter's icon | f37b3de6b26f |
| gtSOL | gateMurAxe4YFoUR6J63gXGKtkbTfdkMdLjZrCmThFP | CoinGecko image for this coin (`coin-images.coingecko.com/coins/images/68906/large/gtsol.png`) | Coin added from CoinGecko's category; CoinGecko lists this mint as the coin's Solana address. Not yet compared by eye with the issuer's on-chain image or Jupiter's icon | 276216e3f95a |
| MXSOL | 7cBuurYDdaqxnem7KyMTci6SWhjJKroZ6NUjqH2ewEPB | CoinGecko image for this coin (`coin-images.coingecko.com/coins/images/102175263/large/mxsol.png`) | Coin added from CoinGecko's category; CoinGecko lists this mint as the coin's Solana address. Not yet compared by eye with the issuer's on-chain image or Jupiter's icon | 7d4a216ff209 |
| hyloSOL | hy1oXYgrBW6PVcJ4s6s2FKavRdwgWTXdfE69AxT7kPT | CoinGecko image for this coin (`coin-images.coingecko.com/coins/images/70473/large/hylosol.png`) | Coin added from CoinGecko's category; CoinGecko lists this mint as the coin's Solana address. Not yet compared by eye with the issuer's on-chain image or Jupiter's icon | 2d7f27d524c2 |
| bonkSOL | BonK1YhkXEGLZzwtcvRTip3gAL9nCeQD7ppZBLXhtTs | CoinGecko image for this coin (`coin-images.coingecko.com/coins/images/37473/large/bonksol.jpg`) | Coin added from CoinGecko's category; CoinGecko lists this mint as the coin's Solana address. Not yet compared by eye with the issuer's on-chain image or Jupiter's icon | 09a8d555f3f4 |
| stSOL | 7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj | CoinGecko image for this coin (`coin-images.coingecko.com/coins/images/18369/large/logo_-_2021-09-15T100934.765.png`) | Coin added from CoinGecko's category; CoinGecko lists this mint as the coin's Solana address. Not yet compared by eye with the issuer's on-chain image or Jupiter's icon | fe262331d3d7 |
| BGSOL | bgSoLfRx1wRPehwC9TyG568AGjnf1sQG1MYa8s3FbfY | CoinGecko image for this coin (`coin-images.coingecko.com/coins/images/54550/large/bgsol-logo.png`) | Coin added from CoinGecko's category; CoinGecko lists this mint as the coin's Solana address. Not yet compared by eye with the issuer's on-chain image or Jupiter's icon | 3eb366ed9efb |

## Lenders

The "Best rate right now" box shows the mark of the lender behind the rate. For liquid staking it shows
the staking coin's own logo from the list above.

| File | Source | Check | Hash |
|---|---|---|---|
| protocols/kamino-lend.png | `kamino.com/apple-touch-icon.png`, Kamino's own site icon (read 11 Dec 2026) | Same mark as DefiLlama's icon for kamino-lend | b4b67efcbad4 |
| protocols/jupiter-lend.png | `jup.ag/apple-touch-icon.png`, Jupiter's own site icon (read 11 Dec 2026) | Same mark as DefiLlama's icon for jupiter-lend | f90f02e69b66 |

## Native SOL

Native SOL and wrapped SOL share the registry mint `So11111111111111111111111111111111111111112`
(`registry.wsol`). The SOL logo is filed under that mint, so the wallet row for native SOL and the
lending rows for SOL show the same mark.

## Not used

- Anything picked by ticker or name search.
- CoinGecko's generic Solana images for dSOL, hSOL and dfdvSOL: they are not the issuers' marks.
- Website favicons for coins. Wallet site icons were only used to confirm the package icons.
