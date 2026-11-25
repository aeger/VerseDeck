# Plan: HUD reader, trade routes and mining scans

Written 2026-11-24. This is a plan only; nothing is built yet.

## Goal

Verse Deck shows three new things on the Edge, and none of them needs an overlay on the game:

1. **The real flight mode.** Flight shows SCM, spooling nn%, or NAV, read from the HUD. Today the switch just flips each time the deck sends the key, so it drifts out of step with the game.
2. **Trade routes.** A Trade block lists the best runs from where you are, for the ship you're in and your budget, then where to sell what's in the hold.
3. **Mining scans.** Industry shows the ore, how many rocks the scan adds up, and the price, read from the mining scanner's RS number.

## What we already have

| Piece | Where | Reused for |
|---|---|---|
| Tray app: WebSocket server, log tail, key sender | `companion/src/VerseDeckLink.cs` | Hosts every new service; new message types go to the widget |
| Log parser: ship, seat, location, QT route | `widget/VerseDeck/scripts/parser.js` | Trade start point, ship's cargo space, per-ship HUD regions |
| Drawn Flight and Industry panels, Data blocks | `ui.js`, `art.js` | Show the real mode, the ore scan, and a new Trade block |
| OCR test scripts and findings | memory `sc-hud-ocr-findings`; scratchpad `ocr.ps1`, `crop.ps1` | Starting point for regions and states |
| Headless Edge harness | `dev/cdp.js` | Tests the widget with recorded readings |

**New find in `Game.log` (2026-11-24):**
- Opening a commodity terminal logs `CommodityUIProvider::LoadShopInventoryData ... shopName[...] commodityName[...] Available Box Sizes`.
- Item purchases log `SendShopBuyRequest ... shopName[...] client_price[...] itemName[...] quantity[...]`.

So the log already says which terminal you're at and some of what you buy. Commodity buy and sell lines haven't been seen yet, because no trade runs are in the logs. The session recording should capture some.

## Shared building blocks (build once)

1. **Screen grab.** Copy a small rectangle from the game monitor (3840x2160) a few times a second.
   - Start with GDI BitBlt, which works with Borderless mode.
   - Grab only the calibrated rectangles, never the full frame, so the cost stays at a few milliseconds.
   - Only run it while the game window is in front.
2. **Region store.** Keeps rectangles per ship and per kind (mode label, spool banner, RS number, terminal list), in `%APPDATA%\VerseDeckLink\regions.json`.
   - Calibration is drawn on a saved screenshot inside a tray app window, not on a live overlay.
   - The Spool banner sits in the same spot on every ship, so it gets one shared region.
3. **Matcher.**
   - (a) **Word matching:** compares a region to saved pictures of each state (SCM/GUN, NAV/QT, NAV/FLT, blank), using brightness and outlines. It flips the colours for inverted HUDs like the Galaxy's.
   - (b) **Digit matching:** reads numbers in the HUD font (spool %, RS number) from saved pictures of 0-9 and %.
   - (c) **Windows OCR:** for terminal screens, snapping each name it reads to the closest known name.
   - All three return a value and a confidence.
4. **Stability filter.** Only accepts a value after it reads the same for N frames in a row, and keeps the last value through blanks. The same code serves the mode label, spool % and the RS number.
5. **UEX data cache.**
   - Fetches `commodities_prices_all`, `terminals`, `terminals_distances` and `vehicles` from `api.uexcorp.uk/2.0`.
   - Prices are refreshed every 30 minutes; terminals and distances every 12 hours.
   - Stored on disk so the deck works offline using the last copy.
   - One cache serves both trade and ore prices.
6. **Name table.** Matches game names (log location codes, `shopName`, ship class names, ore names) to UEX ids.
   - It grows from logs and recordings.
   - This is the slow part, so we start it early.
7. **New messages to the widget:**
   - `hud` (mode, spool, confidence),
   - `trade` (routes, hold, freshness),
   - `scan` (ore, count, price).

## Phases

### Phase 0: Record a session (needed before any reader code)
- Add a `--record` mode to the tray app. It saves a JPEG of the game monitor every 2 s, plus extra frames whenever the log shows an event (seat, QT, shop, terminal). It also saves the matching `Game.log` lines.
- Output goes to `%APPDATA%\VerseDeckLink\sessions\<date>\`, roughly 1-1.5 GB per hour at 4K.
- The capture code written here is the same capture code the readers use later, so nothing is thrown away.
- For transitions where timing matters (the blink and the spool fill), an NVIDIA App clip is better than 2 s stills. Frames can then be pulled out with ffmpeg, which would need installing.
- I then go through the frames and log, and write up the states, regions, terminal screens and new log lines.

### Phase 1: Trade v1, no OCR (quickest win)
- UEX cache plus the location from the log plus the ship's cargo space plus a budget you set from the deck.
- The route maths: amount = the smallest of hold space, buy stock, sell demand, and budget ÷ price. Rank by profit, then profit per GM of distance.
- Leave out terminals that can't load the right box sizes, and prices older than X hours (shown greyed out).
- Trade block: the top 3 runs from here; tap one to see details. Once log lines show cargo was bought, it switches to "sell the hold".

### Phase 2: Reader core plus the real SCM/NAV state
- Build the screen grab, region store and calibration window, the matcher's word and digit parts, and the stability filter.
- Collect reference pictures from the Phase 0 frames for the Railen, Eclipse and Galaxy.
- Flight shows the real mode. The SCM/NAV key in Systems uses the real state instead of flipping.
- Testing: replay the saved frames through the matcher in a unit test, with no game needed.

### Phase 3: Mining scan
- Port the signature table and lookup rules from sc-ore-scanner (MIT; add `THIRD-PARTY-NOTICES` and credit MrKraken).
- Digit matching on the RS number, then ore, count and UEX price shown in the Industry panel.

### Phase 4 (optional): Read terminal screens
- At a commodity terminal (spotted from the log line), read the list with Windows OCR and snap names to the UEX list.
- That gives exact live prices at the terminal you're standing at, which go into the trade maths.
- Possibly later: submit them to UEX as a datarunner. That needs a token and approval.

## Watch: patch 5.0 (expected around early December 2026)
- Jeff heard on 2026-11-25 that 5.0 adds telemetry. I couldn't confirm it in a search, so check the patch notes when it ships.
- If the game gives players its own data (a local API, a file or a stream of events), use that for the flight mode, ship and trade data, and keep OCR only for what it doesn't cover.
- Either way, a big patch can move the HUD and rename log lines. Re-record a session on 5.0 before building Phase 2.

**Log find (2026-11-25):** a commodity purchase logs
`CommodityUIProvider::SendCommodityBuyRequest ... shopName[...] price[2749] shopPricePerCentiSCU[27.49] resourceGUID[...] quantity[100 cSCU] boxSize[1]`.
That's the price, the quantity and the box size for each purchase. `resourceGUID` still has to be matched to a commodity name. `ClSetSelectedPlayerLocationInfo` gives the LocationId whose cargo is selected. Sell lines haven't been seen yet.

## Risks
- **Window mode:** the screen grab needs Borderless or Windowed mode; Exclusive Fullscreen may return black frames. Check in Phase 0.
- **Anti-cheat:** this is a read-only screen grab, the same thing OBS does, so Easy Anti-Cheat shouldn't be an issue.
- **Game patches** can move the HUD or rename log lines. Calibration and the name table are meant to be updated as that happens.
- **Stale UEX data** at quiet terminals: show how old each price is.
- **UEX terms:** fine for Jeff's own use. Ask UEX before ever publishing the tool.

## Session checklist (Phase 0)
- In each ship you'll use (Railen, Eclipse, Galaxy and others): SCM to NAV and back, one quantum jump, flying near a bright planet and in the sun's glare.
- Mining: scan several rocks with the ship and, if possible, hand mining, including ones that read as ambiguous.
- Trade: open a commodity terminal, look at the buy and sell lists, buy a little, fly it somewhere and sell it.
- Open the mobiGlas wallet once, for the balance.
- Note the window mode and the HUD colour and brightness settings.
