# Plan: game telemetry, trade routes and mining scans

Written 2026-11-24. Rewritten 2026-12-06, after we found the game's own telemetry stream. This is a plan only; nothing is built yet apart from the Phase 0 recorder.

## What changed (2026-12-06)

Star Citizen now streams its own state to programs on the same PC. CIG provides it, not GameGlass, and GameGlass says "None of the telemetry is exclusive to GameGlass". ([GameGlass data page](https://gameglass.gg/games/star-citizen/data))

- **Endpoint:** gRPC, unencrypted, on `127.0.0.1:2942`, service `sc.game.telemetry.v1.GameTelemetryService`.
- **Methods:**
  - `TelemetryStream`: a stream of state frames.
  - `TriggerGameAction`: takes `actionName` and an optional `holdMs`, and returns a status such as OK, UNKNOWN_ACTION, MAP_INACTIVE, RATE_LIMITED, FAILED or HOLD_NOT_ALLOWED.
  - `ListTriggerableActions`: returns `actionName`, `category` and `holdable` for each action.
- **Switch:** the user environment variable `GRPC_CLIENT_SERVER_ENABLED=true`. From 5.0, `user.cfg` also needs `server.game.telemetry.enabled = 1` and `server.game.telemetry.debug.displayinfo = 1`. **Both are already set on this PC** (GameGlass Hub set them).
- **Seen in our logs:**
  - LIVE 4.10 (2026-12-06): `Service 'sc.game.telemetry.v1.GameTelemetryService' registered ... Endpoint '127.0.0.1:2942'`.
  - PTU 5.0 (2026-12-05): `GRPC Server> No services configured`. GameGlass marks PTU as "Disabled" for now.
- **Field list:** GameGlass Hub ships the message definitions (protobufjs JSON in `resources\app.asar`, `dist/main/index.js`). I read them on 2026-12-06. A copy for reference is in that session's scratchpad (`telem\descriptor.json`). We write our own `.proto` from the field list rather than copying their bundle.

What it replaces:

| Was planned | Now comes from telemetry |
|---|---|
| OCR of the SCM/NAV label and spool banner | `vehicle.masterMode` {mode NAV/SCM/STEALTH, spooled}; marked PTU-only on GameGlass's page for now |
| Quantum state from the log | `vehicle.quantumTravel` {state OFF/IDLE/ALIGNING/TRAVELING/COOLDOWN, spoolRatio, calibrationRatio, destination, etaSeconds, remainingDistanceM} |
| Wallet balance (OCR or typed in) | `actor.state.uecBalance` |
| Location from log codes | `actor.state.location.hierarchy[]` {id, displayName}, jurisdiction, armisticeZone |
| Ship from log class names | `vehicle.name / className / manufacturer / type` |
| Shields, power, doors, lights, gear, flight settings shown as the last key pressed | real state: power (9 systems), shields (level, faces), doors (open, lock), lightsEnabled, flight state and the 19 flight settings, annunciators |
| Mining mode | `actor.state.operatorMode` (FLIGHT, COMBAT, MINING, SALVAGE, QUANTUM_NAVIGATION, …) |
| Pressing keys and the kb1_ bind setup | possibly `TriggerGameAction(actionName)`. Test first: if it takes the same names as `actionmaps.xml` (`v_toggle_landing_system` and so on), the deck needs no key binds and no window focus |

Still not in telemetry, so these keep their earlier plans:
- **Commodity prices and routes:** UEX. Cargo bought comes from the `SendCommodityBuyRequest` log line.
- **The mining scanner's RS number:** still OCR, or port the signature table from sc-ore-scanner.
- **Cargo hold contents.**

## Shared building blocks

1. **Telemetry client in the tray app.**
   - It connects to 127.0.0.1:2942 when the game runs, reconnects when the game restarts, and is quiet when the stream is off.
   - It boils each frame down to the fields the deck uses and sends a `telemetry` message to the widget. It sends on change, capped at about 10 per second.
   - **Tech choice:** the tray app builds with .NET Framework `csc.exe`, which has no HTTP/2 client for unencrypted gRPC. Move the tray app to .NET 9 (SDK installed) using `Grpc.Net.Client` plus `Google.Protobuf`, published as one exe. Keep the same features and tests.
2. **Widget state.** Each block shows the real game state when telemetry is live, and falls back to today's log and last-pressed behaviour when it isn't. Nothing breaks if CIG switches telemetry off.
3. **UEX data cache:** as before. `commodities_prices_all`, `terminals`, `terminals_distances` and `vehicles`; prices every 30 minutes, terminals and distances every 12 hours; stored on disk.
4. **Name table:** matches telemetry location ids and display names, log `shopName`s and ship class names to UEX ids. Telemetry's display names should make this much easier than log codes.

## Phases

### Phase 0: Recorder (done, 1.3.0) plus a telemetry capture
- The screen and log recorder is in Verse Deck Link 1.3.0. It's still useful for mining screens and terminal screens.
- **Next:** a throwaway test client (Node, `@grpc/grpc-js`, in the scratchpad) that, while Jeff plays LIVE:
  - (a) calls `ListTriggerableActions` and saves the list,
  - (b) saves the telemetry stream to a file,
  - (c) tries `TriggerGameAction` with one harmless action (lights).
- That tells us which fields LIVE really fills in and whether actions use actionmaps names.

### Phase 1: Telemetry in the deck
- Tray app on .NET 9 with the telemetry client.
- Flight shows real SCM/NAV/spool and quantum progress. The Systems toggles show real state (gear, lights, doors, power, shields).
- The Data blocks get real wallet, location, ship, fuel and vitals.
- If `TriggerGameAction` works: deck keys send actions by name and only fall back to key presses. The bind setup becomes optional.

### Phase 2: Trade v1
- UEX cache, telemetry location, ship and `uecBalance`, plus cargo space from UEX vehicles.
- The route maths: amount = the smallest of hold space, buy stock, sell demand, and budget ÷ price. Rank by profit, then profit per GM of distance.
- Leave out terminals that can't take the right box sizes, and grey out old prices.
- Trade block: the top 3 runs from here. After a `SendCommodityBuyRequest` it switches to "sell the hold".

### Phase 3: Mining scan
- `operatorMode = MINING` tells us when to look.
- OCR of the RS number with digit matching (the earlier OCR findings still apply), then the signature table ported from sc-ore-scanner (MIT; add `THIRD-PARTY-NOTICES`, credit MrKraken). Show the ore, rock count and UEX price on Industry.

### Phase 4 (optional): Read terminal screens
- Windows OCR at commodity terminals for exact local prices. Maybe submit them to UEX later.

## Risks
- **Telemetry is in active development.** Fields differ between LIVE and PTU, and many are PTU-only today. Keep the log and last-pressed fallbacks, and turn each feature on when its field arrives.
- **CIG can rate-limit actions** (there's a RATE_LIMITED status) or narrow what's allowed. Key presses stay as the fallback.
- **The .NET 9 move:** the new exe is larger. Re-run all companion tests and the widget link test before switching.
- **Stale UEX data:** show how old each price is. UEX terms are fine for Jeff's own use; ask before publishing.

## Log finds kept from earlier
- A commodity terminal opening logs `CommodityUIProvider::LoadShopInventoryData ... shopName[...] commodityName[...] Available Box Sizes`.
- A commodity purchase logs `SendCommodityBuyRequest ... shopName[...] price[2749] shopPricePerCentiSCU[27.49] resourceGUID[...] quantity[100 cSCU] boxSize[1]`.
- No sell line has been seen yet.

## Notes from 2026-12-07
- **LIVE field check:** a 5-hour recording (telemetry.jsonl) never carried location, operatorMode, vehicle.masterMode, quantumTravel, shield level or quantum fuel. Wallet, ship, power, gear, lights, IFCS, speed, H2 and seat all work.
- **First sell line:** `SendCommoditySellRequest ... shopName[...] amount[14844] resourceGUID[...] quantity[4] transactionMode[Location]`. amount is the total; there is no per-unit price or commodity name.
- **Annunciator field 6 conflict:** GameGlass's schema has it as the QDRV lamp; the community schema used by [dembadger/star-citizen-telemetry-simulator](https://github.com/dembadger/star-citizen-telemetry-simulator) (MIT, from Sokren/sc-telemetry-deck) has it as master_mode (1 NAV, 2 SCM). Link 2.1.3 records the raw value as `ship.a6`; compare it with SCM/NAV presses in the next recording. If it tracks, light the SCM/NAV switch from it.
- **Simulator:** that tool serves synthetic frames on 127.0.0.1:2942 with the game closed, so the deck's telemetry paths can be tested without playing. Its schema is a smaller subset than ours.
