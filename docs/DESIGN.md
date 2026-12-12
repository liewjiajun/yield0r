# yield0r design system

Design read: a money tool for crypto users and hackathon judges, dressed as a 1997 personal homepage,
built with plain CSS, a pixel font and stepped animation, under rules strict enough to check by script.

Dials (taste skill): variance 6, motion 7, density 6.

## The one idea

**Every 90s gimmick carries a real fact.** Nothing on the page is decoration only.

| Gimmick | Its job |
|---|---|
| Scrolling marquee (one, at the top) | Live ticker of the top rates |
| Hit counter digits | Odometer for real numbers: the best rate now, and what the wallet earns per year |
| Blinking NEW badge | A venue whose rate rose in the last 24 hours (real data) |
| Under construction strip | The honest list of what is not built yet |
| Windows 95 dialog box | The confirmation for a move, and every error |
| Chunky progress bar | Which transaction of the move has landed |
| Spinning coin | The zero in the name, and the loading and success mascot |
| Visited link colour | Not used. Links have one colour per ground. |

If a gimmick cannot be given a job, it does not ship. No fake hit counter, no guestbook, no sound,
no cursor trail, no custom cursor.

## Rules a script checks (`python3 tools/lint-design.py`)

1. **16 shared colours.** Only the light stylesheet can add desktop teal (#009999). All colours come from the
   216 colour web-safe set.
2. **No curves.** `border-radius` is never set. Corners are square everywhere.
3. **Nothing eases.** Every `animation` and `transition` uses `steps()`. Frame times and fixed
   durations are 125, 250, 500 or 1000 ms only. A sprite strip runs for frames times its frame
   time, set through a CSS variable.
4. **Even pixels.** Every `px` length is even. Spacing is a multiple of 4.
5. **No long dashes** (U+2013, U+2014) anywhere in `src`.
6. **No gradients, shadows or filters in CSS.** A gradient is a dithered PNG tile. Depth is a bevel.

## Palette (one job each)

| Token | Hex | Job |
|---|---|---|
| `--navy` | `#000033` | Page ground. Text on light surfaces. Stands in for black. |
| `--deep` | `#000066` | Wells and table stripes on the dark ground |
| `--royal` | `#000099` | Title bars, the primary button |
| `--link` | `#0000CC` | Links on grey panels |
| `--cyan` | `#00CCFF` | Links and anything clickable on the dark ground |
| `--lime` | `#00FF66` | Every rate (a percent) on the dark ground. Nothing else is lime. |
| `--green` | `#006600` | Every rate on grey panels |
| `--sun` | `#FFCC00` | Money amounts, coins |
| `--hot` | `#FF0099` | The webmaster's voice: page headings and badges. Never on a money fact. |
| `--red` | `#FF3333` | Danger on the dark ground (a failed maxx, an error) |
| `--blood` | `#990000` | Danger on grey panels |
| `--paper` | `#FFFFCC` | Body text on the dark ground |
| `--grey` | `#CCCCCC` | Panel face: windows, buttons, table headers |
| `--white` | `#FFFFFF` | Bevel highlight only |
| `--shade` | `#666666` | Bevel shadow only |
| `--coal` | `#333333` | Bevel dark edge, secondary text on grey |

Text pairs that pass WCAG AA (checked by hand, the lane re-checks by script): paper, cyan, lime,
sun, hot and red on navy; navy, coal, green, link and blood on grey; paper on royal; navy on sun,
lime and hot. White text on hot fails: use navy.

Dark keeps the original star desktop. Light takes its cues from Windows 95: silver bevelled controls, navy title bars with white text, and white data panels. The desktop behind them is a static, original pixel landscape inspired by Windows XP. Desktop teal remains the fallback. The wallpaper has its own landscape palette; it does not change the colours of the interface or sprites. Rebuild it with `python3 tools/pixels/dayhill.py`. On first visit, and whenever no choice is saved, the page is light, whatever the system asks for. One pixel button in the top right corner switches themes and remembers the choice on this device. Its moon switches to dark; its sun switches to light. Changing the theme never changes the wallet state or the data.

## Type (three faces, three jobs)

| Face | Job |
|---|---|
| Pixelify Sans (self-hosted from `@fontsource/pixelify-sans`, weight 400 only) | Headings, buttons, title bars, badges, labels |
| Times New Roman stack (`"Times New Roman", Times, serif`) | Paragraphs. It is the 1997 browser default, which is why a serif is right here. |
| Courier New stack (`"Courier New", Courier, monospace`) | Every number and every address, so columns line up |

Pixelify Sans is used at 22px and 44px only. The font is drawn on a grid of 11 units to the em, so
one font pixel is 2 CSS px at 22 and 4 CSS px at 44, the same as one art pixel at 2x and 4x. Every
other size blurs. Times and Courier use 16 and 18 (body).

## Shape and surface

- **Art pixel = 2 CSS px.** Sprites are drawn small and shown at exactly 2x, 4x or 8x with
  `image-rendering: pixelated`. Never a fraction.
- **One bevel.** Raised: 2px border, white on top and left, shade on bottom and right, with a 2px
  coal outer edge on bottom and right. Sunken (wells, inputs, pressed buttons): the same, swapped.
- **Windows.** Grey face, raised bevel, a royal title bar with paper text in Pixelify Sans, and a
  square close box. Used for the wallet box, the move dialog and errors.
- **Ground.** Navy with the `stars` tile. Content sits in one centred column, 960px at most,
  16px gutters on a phone.
- **Focus.** A 2px dotted outline in paper (on dark) or navy (on grey), 2px offset. Always visible.
- **Press.** A pressed button swaps to the sunken bevel and its label moves 2px down and right.
  No easing.

## Motion

Low frame counts and stepped timing are the "poorly made" part. The geometry stays exact.

| Motion | Spec | Why it moves |
|---|---|---|
| Marquee | Jumps 4px every 125 ms. Pauses on hover and focus. One per page. | Live rates |
| Blink | 1 Hz, `steps(1)`. Only on NEW and on the one thing the user must do next. | Attention |
| Sprites | Frame swap with `steps(n)` on `background-position` | Identity, loading |
| Odometer | Digits roll in 4 steps over 500 ms when the number changes | A number changed |
| Progress bar | One 16px block appears per stage, no slide | A transaction landed |

`prefers-reduced-motion: reduce` stops everything: sprites show frame 1, the marquee becomes a
still line. Animate only `transform`, `opacity`, `background-position` and `visibility`.

## Sprites

The contract is `src/lib/sprites.json` (name, width, height, frames, ms). Files are horizontal
strips at `public/px/<name>.png`. Colours: the 16 above plus transparent. No anti-aliasing.
Wallet and token logos keep their original colours and proportions. Use a small local PNG beside
the name; look up coins by mint, not by ticker. Sources are listed in `docs/LOGOS.md`.

Risk levels are not shown on screen (round 12). The server still works them out, and a place with a danger
flag is still kept out of what the site offers.

The three steps above Your wallet use the existing Wojaks at 96px, with a 2px navy border and no motion.
The first two pictures come from the README. The third uses Yielding and its caption, "ahhh im yieldinggggg".
In a maxx dialog, only a finished maxx shows that picture above "Yieldmaxxed.". It never appears on a failure,
a partial, a rejection, a timeout or a practice run. The dialog keeps its 192px desktop and 96px phone sizes.

## Tooltips

A classic Windows 95 tooltip: a `--paper` box with a 2px navy border, square, 16px Times, no shadow,
280px wide at most. `Tip` wraps a word; `TipMark` is a small square `?` for a table header.

- The trigger is a real button styled as text with a dotted underline, so it looks tappable. It opens
  on hover and keyboard focus, and on tap. Escape, blur, a tap outside or a second tap close it. One
  is open at a time.
- On a desktop it floats under the word and is kept inside its window. Under 720px it sits in the flow
  under the word, so it never makes the page scroll sideways.
- Every sentence lives in `src/lib/client/tips.ts` and is written once. A note under a value that
  says the same as its tooltip is removed.
- "Not measured" and "Not reported" explain themselves wherever they appear. "Go to <place>" on a row of All
  rates has a `?` next to it that says the user must do it on that site.

## Show less

A first time visitor sees one line per thing. Fine print goes into a tooltip or the row's Details.
A holding is one line (amount, where, value, rate). A suggestion is one line (where, rate, gain a year, a
swap tag) and its button. All rates shows Where (plain text, no link), Category, Rate, Size, one action ("Maxx here" on
every row yield0r can maxx into, "Go to <place>" on every other row), and Details; what you earn and the 30 day average sit in Details. Top yields leaves out
lending a staking coin that pays less than 0.1% more than holding it, judged per list (Stables, SOL).

## One job per screen

The app is for people who want to see the best yields and maxx. Each screen does one job; detail sits behind
Details or a tooltip.

- Plan dialog: the title names the coin and the place once ("Maxx USDC to vSOL staking", "Maxx your SOL/USDC
  pool share to USDC on Jupiter Lend", "Take both coins out of the SOL/USDC pool"). Its two rates live only in
  the strip under it. A practice run is one line above the strip and nothing else. On a phone the action row
  is sticky at the foot of the scrolling backdrop, on the dialog's own grey.
- "Where to?": a pool share's "Take both coins out" first, then "Same kind of coin" (`staysInKind`), then
  "Changes what you hold". Each group highest rate first, unknowns last; a group with no rows has no heading.
  A row is logos, name, the rate at the right, "Pick"; under the name only the tag.
- A holding: its line, the best suggestion with one button ("Maxx it", or "Practice run" for a pasted
  address), an optional Liquidity pool choice, then "Other places". Under $1 a year the gain is said as a rate
  gap. The tiny holdings note joins the status line; only a real warning about the wallet gets a yellow box.
- A pool choice is a shortcut to a picked move, not a personal rate or a gain. Of actionable pairs containing
  the held mint, show the highest known annualised gross fee yield from the last 24 hours. Put "Also on
  liquidity pools" above a matching yellow suggestion row. Name the partial swap inside its outlined tag
  before "Maxx it". No pool shares, unrelated pairs or weekly fallback here. "Other places" keeps its
  full list even when there is no shortcut.
- Top yields: two lists of three, Stables and SOL, side by side (stacked on a phone), with "Maxx here" on each
  row, and on the row of every movable place in All rates. With a wallet it opens "Maxx what?" (the holdings
  that can go there, same kind first) or, for exactly one, the plan itself. With no wallet it scrolls to the
  wallet box, focuses it and says "Connect or paste a wallet first. Then pick where to maxx."
- "How yieldmaxxing works" is a heading. All three steps stay visible. Only "More on yieldmaxxing" folds. All rates has no filter for whether a row can be maxxed: the
  button or the link on each row says it.

## Where to?

Every wallet holding has one small button, "Other places", under its best suggestion. A move started from a
suggestion opens the same plan screen as any other move.

- The button opens a dialog, "Where to?": chips All, Lending, Liquid staking, Liquidity pool; a search box;
  "N of M places"; then the groups above. Eight rows across the groups, then "Show all N".
- The list is `destinationsFor` in `src/lib/client/places.ts`: actionable venues that are not watch rows,
  have no danger flag and are not where the holding already is, plus pools that carry `move`, other than
  the holding's own. Places with a danger flag are left out without a line saying so.
- A tag shows when the coin changes: "swaps to JitoSOL", or "becomes SOL and USDC" for a pool. A pool's rate
  is its fee yield, with the Fee yield tooltip. A pool share gets "Take both coins out" as its first line.
- Pick opens the same plan screen: three lines (You put in, You get about, Cost). When the move changes what
  the user holds, one line stays visible under them (`exposureLine`). A swap that moves the price by 1% or
  more gets a visible line. Payback shows only for a move inside one kind of coin with no pool. Back
  returns to the list.
- A pool share in the wallet is one line: "SOL/USDC pool share on Raydium · $2,410 · 12.4 SOL and 1,205 USDC ·
  fee yield 24.46%".
- A pool row that carries `move` has "Maxx here" on its row in All rates. Every other pool has "Go to <place>"
  there instead, and its Details say nothing about whether it can be maxxed.
- Up to three transactions. A part that lands before the next fails says where the money waits, in the
  plan's own words. After 90 seconds with no answer the dialog says yield0r stopped waiting and the maxx may
  still land; it never says nothing moved then.

## Amount box

A move takes the whole holding unless the user says less. The plan screen has one row above its three lines:
"Amount", a text field (decimal keyboard on phones), the coin symbol, then small plain buttons Half, Max and
Update. Approve stays the one primary button.

- Half and Max fill the field. Half is half of what can move, cut to the coin's decimals, never rounded up.
  Max is the whole holding, less 0.02 SOL for SOL in the wallet itself.
- Update, or Enter in the field, asks for a new plan for the typed amount. It is off until the field holds a
  valid amount that differs from the planned one.
- A bad amount shows one plain sentence under the row ("USDC has 6 decimal places.", "You have 1,735 USDC in
  Kamino Lend.") and keeps Update off. The planned amount itself is never shown as an error.
- The box shows only before anything is sent: a plan (passed or failed, so a smaller amount can be tried) and a
  failure with nothing signed. Never while planning, in the wallet, sending or after. It shows in a practice
  run too. A move from a suggestion shows it in the app; the pinned suggestion markup is the dialog without it.
- At 320 wide the row wraps; nothing scrolls sideways. Every button and the field are 44px tall or more.

## Fee yield window

A pool's fee yield is the last 24 hours of trading fees over its size, as a yearly rate: what Raydium, Orca and
Meteora each show as the headline. A pool with no 24 hour figure uses 7 days. Details names the window and, under
a 24 hour headline, adds "Over the last 7 days it was X%." Nothing else about the 7 day figure shows by default.

## Words

- **Jokes live in the chrome. Money lines are plain.** Headings, the marquee frame and badges may
  sound like a 1997 homepage. Amounts, rates, risks, costs, confirmations and errors are plain,
  exact English with the number in the sentence.
- No leetspeak beyond the name. No "elevate", "seamless", "unleash".
- No long dashes. No hyphen used as punctuation. Sentence case. Short sentences.
- A rate always says where it came from and when.
- Buttons name the action: "Maxx it", "Maxx here", "Other places", "Pick", "Approve in wallet", "Look at this
  wallet", "Cancel".

## Layout

- Desktop: header (wordmark, one line of what it does, odometer), then **How yieldmaxxing works**,
  **Your wallet**, **Top yields now**, **All rates**, the under construction strip,
  and the footer with the legal line, the maker credit and data credits.
- Phone (390px wide): one column. Tables become two-line rows: name and rate on the first line,
  the rest under it. Nothing scrolls sideways except the marquee. Tap targets are 44px or taller.
- Data credit sits directly under the data it covers: "Data by CoinGecko API", "Pool data by
  GeckoTerminal", each a link, shown in every load state. Text credit only: do not redraw their logos.

## Round 12 (10 Dec 2026)

The owner reviewed the live site. His users want to see the best yields and act on them.

1. No risk words. "Caution", "Higher risk", the risk badges, tooltips and risk sentence lists are gone from
   every screen, and so is the line counting places left out. The server still works out every flag, and a
   place with a danger flag is still kept out of suggestions, "Where to?", Top yields and the headline rate.
   "Not measured" and "Not reported" keep their tooltip. Plan lines that are not risk flags stay.
2. No Notes. The "Notes (N)" fold under All rates is gone, and the wallet's yellow box no longer lists notes
   about data sources. The warnings stay in the API answers. A failure to load still shows its error state.
3. The credit note under All rates reads: "Rates shown are from data. yield0r is not responsible for losses.
   Do your own research."
4. Light is the default. The server HTML says light, the first paint script applies a saved choice, and the
   theme colour meta is set from the page ground by that same script, so nothing flashes.
5. "Maxx here" sits on every movable row of All rates, not in Details. Since round 13 every other row has
   "Go to <place>" there instead. At 390
   and 320 wide the button wraps beside Details and nothing scrolls sideways.
6. The Where column of All rates is plain text. Links stay inside Details.
7. The action is called maxx: "Maxx it", "Maxx here", "Maxx what?", "Maxx USDC to vSOL staking", "How
   yieldmaxxing works", and "Yieldmaxxed." on the done screen. A sentence about coins or money keeps the plain
   verb ("Nothing moves until you approve in your wallet.").
8. The pools page is gone. `/pools` redirects home; every pool is in All rates.
9. The wojak marks a finished maxx (see Sprites).

## Round 13 (10 Dec 2026)

Every row of All rates yield0r cannot maxx into has "Go to <place>" next to Details, a small button that
opens the pool or app in a new tab, and a `?` saying the user must do it on that site; the "Can maxx" filter,
"Compare only" and "You can maxx into this pool from Your wallet." are gone (`src/lib/client/elsewhere.ts`).

## Taste skill rules we override on purpose, and why

Marquee, blink, serif body, a restrained palette with white data panels in light mode. The
brief asks for 1997. Everything else in the skill stands: no long dashes, no fake numbers, no
filler verbs, hero fits the first screen, one label per action, full loading, empty and error
states, AA contrast, reduced motion.
