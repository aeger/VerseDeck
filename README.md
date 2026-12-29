# Verse Deck

A Star Citizen touch control deck and cockpit display for the Corsair XENEON EDGE.

<!-- images:start -->
![The Home screen in the Extra Large slot: ship, health, helmet, speed and location panels over the tab tiles](docs/images/home.png)

[Screenshots](#screenshots) · [Install](#install) · [The screen](#the-screen) · [The blocks](#the-blocks) ·
[Widget settings](#widget-settings) · [The control deck](#the-control-deck) ·
[Troubleshooting](#troubleshooting) · [Building from source](#building-from-source)
<!-- images:end -->

- **Touch control deck.** 180 keys in 16 blocks: Flight, Power, Targeting, Weapons, Shields, MFD, Systems,
  Mining, Salvage, Ground, Danger, FOIP / Tobii, Suit, Loadout, Emotes and Comms. In the Extra Large slot up to four blocks are on screen
  at once (three when they are all drawn panels, or switch to Grid to fit more), and you choose which block goes in each slot. Key presses are sent by a small tray app,
  Verse Deck Link.
- **Live telemetry.** A status bar shows your ship, location, armistice state, quantum route, active contract
  and objective, FPS and temperatures. A ticker along the bottom shows the latest events from `Game.log`.
  A slot can also show data instead of keys (Navigation, Contract, Rig, Trade or the Event Feed), and the **Data** tab
  swaps the whole deck for the full panels.

<!-- images:start -->
## Screenshots

All pictures are the widget's demo mode, so the ship, location and contract are made up.

**Flight tab.** The Flight and Power panels with the Danger strip. The bar along the top switches to the
second page.

![The Flight tab: Flight and Power panels with the Danger strip](docs/images/flight.png)

**Targeting and Systems.** The second Flight page: lock and cycle targets, decoys and noise, flip switches,
Wings and the door keys.

![The Targeting and Systems page](docs/images/systems.png)

**Pick the block for each slot.** Touch the bar at the top of a slot and it turns into the block list.

![The block list open on the first slot](docs/images/block-list.png)

**Grid mode.** Every block as plain keys, so four fit side by side.

![The Flight tab in Grid mode](docs/images/grid.png)

**Industry tab.** Mining and salvage, with the scanned rock and the refinery job.

![The Industry tab](docs/images/industry.png)

**Ground tab.** Chosen automatically in a ground vehicle or on a hover bike.

![The Ground tab](docs/images/ground.png)

**On Foot tab.** Suit and Loadout, with Emotes, Comms and the Event Feed on the second page.

![The On Foot tab](docs/images/on-foot.png)

**Data tab.** Navigation, contracts and the rig in full panels.

![The Data tab](docs/images/data.png)

**Combat.** Countermeasures, threat lights and the keys you need in a fight.

![The Combat screen](docs/images/combat.png)

**Trade.** The best runs from where you are, with UEX prices.

![The Trade screen](docs/images/trade.png)

**Smaller slots.** The Large slot shows two blocks at a time, the Medium and Small slots one, with buttons to switch.

![The Large slot](docs/images/large.png)

<p>
  <img src="docs/images/medium.png" alt="The Medium slot" height="330">
  <img src="docs/images/vertical.png" alt="The Medium slot on the vertical mount" height="330">
</p>

<p>
  <img src="docs/images/small.png" alt="The Small slot" width="520">
</p>
<!-- images:end -->

## Install

Needs iCUE 5.52 or newer, Windows 10 or 11, and for the tray app the
[.NET 10 Desktop Runtime](https://dotnet.microsoft.com/download/dotnet/10.0) (x64). There are two files, both built from this repo
(see [Building from source](#building-from-source)):

| File | What it is |
| --- | --- |
| `VerseDeck.icuewidget` | The iCUE widget. |
| `VerseDeckLink.exe` | The tray app that presses keys. Only needed for the control deck. |

1. In iCUE open the XENEON EDGE, go to Widgets, click **+** and pick `VerseDeck.icuewidget`
   (double-clicking the file also works).
2. iCUE lists two permissions. Approve both:
   - read `C:/Program Files/Roberts Space Industries/StarCitizen/LIVE/Game.log`
   - connect to `localhost` port `47823` (the tray app on this PC, nothing leaves the machine)
3. Place **Verse Deck** in the Extra Large slot. It also fits every other size and the vertical mount; smaller
   slots show fewer blocks at a time and add a row of buttons to switch between them.
4. Run `VerseDeckLink.exe`. It sits in the system tray and adds itself to the Start menu as **Verse Deck Link**,
   so you can find it again after a restart. Right-click it and tick **Start with Windows** if you want it
   always available. Keep it in one folder (for example `%LOCALAPPDATA%\Programs\Verse Deck Link`); the Start
   menu entry and Start with Windows both follow the copy you ran last.
5. With the game closed, right-click the tray icon and choose **Set up missing keys in Star Citizen...**
   (see Keys the game ships without, below).
6. Start Star Citizen. The status bar fills in as the game writes to its log.

Updating from an earlier version: import the new widget over the old one, replace `VerseDeckLink.exe` and run
the key setup again for the new blocks. The tray app saves your old `deck.json` as a backup
(`deck.v2.backup.json`) and installs the new one.

If the game is installed somewhere else, change **Star Citizen Folder** in the widget settings (iCUE will ask
you to allow the new path) and use **Set Star Citizen folder...** in the tray menu. When the game is running
the tray app finds the folder by itself.

## The screen

### Home

The deck opens on **Home**, a full-screen page of the things you check at a glance, sized to read from across
the desk:

- your ship and seat, SCM or NAV (from the game, not guessed), which of power, engines, weapons and shields
  are on, and tags for gear, landed and lights. On foot the same card shows your name, whether you are on foot
  or in EVA, your CrimeStat when you have one, the last ship you flew, and the session so far (aUEC earned and
  spent, contracts done, deaths)
- **Body:** health as a ring, pulse and body temperature, and food and water bars (amber under 25%, red under
  10%), with a tag when you are downed, injured or intoxicated
- **Helmet:** a helmet picture that turns green, amber or red, and whether it is safe to take it off where you stand (**Safe to remove** in green when the air is
  breathable, **Keep it on** in red when it is not, amber when the air is fine but the temperature is extreme),
  with the outside temperature, gravity, pressure and your suit's oxygen
- speed, hydrogen, boost and quantum fuel
- where you are, the zone, a locked quantum route and the current objective
- the cockpit warning lamps (PWR, WPN, THR, SHLD, COOL, RADR, PROX, HIT, MISL), lit the way the game lights them

Body and Helmet come from the game's telemetry (see Live state from the game), so they work on foot too. Decoys,
noise and guns are on the Combat screen.

Under them is a big tile for each tab: Flight, Industry, Ground, On Foot, Data, Trade and Combat. Tap one to go there,
and tap **Home** at the left of the tabs to come back. The deck does not leave Home by itself; Auto Switch only
changes tabs once you are on one. The ship readings need the game's telemetry (see Live state from the game).

### Combat

The Combat screen is for a fight. It opens by itself the moment something locks on to you or you take a hit,
and you can open it any time from its tab or the Home tile.

- **Lock on:** the screen turns amber. **Missile inbound** (a missile is in the air): it pulses red and the
  **Decoy** and **Noise** buttons (stacked in one column) pulse too, with how many you have left in large numbers.
- The left panel says what is happening and shows the cockpit warning lamps large, three by three.
- **Hits** flash the edges of the screen, on every page, and are counted while the Combat screen is open.
  **Shields down** shows when the shield lamp lights.
- Beside them: guns ready, health, SCM / NAV, speed, boost and hydrogen, and keys for Attacker, Next Hostile,
  Lock Reticle, Missile Mode, Arm More, Gimbals, Shields Max, Weapons Max and Eject (hold).
- When it opened by itself, it closes after 30 seconds with no warnings, or when your ship is lost, and shows a
  short summary (hits taken, decoys and noise used). Opened by hand, it stays until you tap **Exit**.
- A lock or a launch also lights the edge of every other page amber or red, so you see it even with Combat
  closed.

The game's telemetry gives the lock, launch, hit and shield warnings, the countermeasure counts and the gun
states. It does not send hull or shield levels, your target, or where a missile is coming from. Turn off
**Combat Screen On Missile Lock** in the widget settings to open it only by hand.

### The deck

- **Tabs (top left):** Home, then Flight, Industry, Ground, On Foot, Data and Combat, each with its own icon. Each of the first
  four is a layout of its own. A green HERE mark sits on the tab that suits where the game says you are (in a
  ship seat, in a ground vehicle or on foot), so you can see it even after opening another tab by hand. With **Auto Switch Ship / On Foot** on, the deck changes by itself when you take a seat or leave it,
  and picks Ground when the vehicle is a ground vehicle or hover bike.
- **Status bar:** ship and seat state, location with armistice and jurisdiction, quantum route (only while a
  route is locked or you have just arrived), contract and objective with progress, FPS with GPU and CPU
  readings, session time and the LOG and LINK lights.
- **Slots:** each slot shows one block. Each key shows its icon, its name and the key it sends. Green keys
  are the ones you use most, red ones are dangerous.
- **Danger strip (right):** Eject, Self Destruct and Emergency Exit stay in the same place on the Flight,
  Industry and Ground tabs. They only fire after a one second hold.
- **Ticker:** link state, the last key sent, the newest events and the session's aUEC total.

### Choosing what a slot shows

Touch the bar at the top of a slot (the block's name and an arrow). The slot turns into a list of every
block; touch one and it loads there.

- Blocks already on screen are dimmed and say which slot they are in. Picking one swaps the two slots.
- A green edge marks on-foot blocks, an amber edge marks data blocks.
- **Defaults** puts the tab back the way it shipped.
- Touching anywhere else closes the list without pressing a key.

Each tab remembers its own choices. Verse Deck Link stores them (`layout.json`), so they survive iCUE and PC
restarts. When you are happy with the layout you can turn **Block Selectors** off in the widget settings; the
bars shrink back to plain titles and the keys get a little taller.

### The blocks

| Block | What is in it |
| --- | --- |
| Flight | Flight ready, gear, SCM / NAV, quantum, decoupled, cruise, G-Safe, ESP, VTOL, landing, docking, exit seat |
| Power | Power All, Flight Ready, thruster / shield / weapon power toggles, weapon / engine / shield power up and down, reset, the power screen (MFD Resource Network) |
| Targeting | Hostile, attacker, reticle lock, unlock, friendly, all, sub-target, pin, decoy, noise, gimbals, hail |
| Weapons | Guns and missile mode, gimbals, aim mode, staggered fire, missile count, countermeasures, weapons power |
| Shields | Raise a shield face (top, front, bottom, left, right, back), reset, shields power, more / less / max / min |
| MFD | Move between the cockpit screens, cycle the view on the selected screen, jump to a view, repair all (see below) |
| Systems | mobiGlas, star map, lights, scan mode, ping, light amplification, Wings (cycle configuration), open / close / lock / unlock doors |
| Mining | Mining mode, fire and switch laser, modules 1-3, jettison; the drawn panel adds the scanner readout (see Mining readout) |
| Salvage | Salvage mode, gimbal and reset, focus, left / right beam, fracture, disintegrate, beam spacing and axis; the drawn panel adds a nudge pad for each head |
| Ground | Engine, power, lights, brake, boost, brake on idle, doors, locks, look behind (tap on, tap off), exit seat |
| FOIP / Tobii | Head tracking on / off, recenter, pause tracking, webcam, recalibrate face, view self, look ahead, push to talk, proximity talk, voice channel, chat, CommLink |
| Suit, Loadout, Emotes, Comms | On-foot controls |
| Navigation, Contract, Rig, Event Feed | Data instead of keys |
| Trade | The three best cargo runs from where you are, or where to sell what is in your hold (see below) |

**Drawn blocks:** in a wide slot (Large or Extra Large, mounted flat), every key block except Danger is
drawn as a panel of its own:

- **Flight** and **Suit** get a big card with a drawing plus labelled groups.
- **Power** has Power All and Flight Ready side by side as the master switches, a skinny strip each for
  weapons, engines and shields (more, less, on / off), and a lamp board for the eight power groups the game
  reports (power plant, engines, weapons, shields, coolers, life support, gravity, sensors). The lamps and the
  dot on each strip are live from telemetry; the game reports on / off only, not how many pips are assigned.
- **Targeting** puts the cycle keys in a contact list coloured by what they pick (hostile, attacker,
  friendly, all), beside a lock reticle and round Decoy and Noise buttons.
- **Weapons** has a Guns / Missiles selector knob, a missile rack between Arm Fewer and Arm More, and flare
  tubes for the countermeasures.
- **Shields** puts the four faces as arcs round your ship. **Loadout** is a weapon rack: four big cards
  (primary, secondary, sidearm, gadget) between the action keys and the hand keys.
- **MFD** is a cockpit screen in its bezel: the view keys sit round the glass, and the glass shows the view
  sent last.
- **Systems** is an overhead panel with flip switches for lights, light amp and scan mode, a Ping button and
  mobiGlas / Star Map tiles.
- **Mining** puts the module rack beside the rock: tap the rock to fire the laser. **Salvage** has a beam console
  in the middle (big Left / Right Beam keys either side of a drawing of the heads, with Spacing - / + under it)
  and a nudge pad for each head (left and right). The nudge pads only
  appear on the drawn panel, not in Grid mode.
- **Ground** is a dashboard: a start button, Brake and Boost as pedals you hold, and the cabin keys. The
  Ground tab shows Ground + Systems on its first page and Weapons + Comms on the second.
- **Emotes** is a grid of big tiles, one per emote. **Comms** has Accept / Decline as a call card, a big Push
  To Talk and Request Rescue under a hazard cover.

What these panels light up is only what the deck last sent, because the game log does not report it: the
shield face, weapon slot, MFD view, weapon mode and emote sent last stay lit, and the SCM / NAV switch and
the Systems flip switches change over each time you send them. The on-foot view switch steps 1st -> 3rd ->
Far -> 1st like the game's F4, and goes back to 1st when you leave a seat, respawn or start the game. They
drift if you use the keyboard. The missile rack is a drawing, not a live count. In smaller slots these blocks use the plain key grid.

**Drawn / Grid switch:** the small blade after the Data tab switches every block to the plain key grid and
back. The grid fits more blocks on one screen (the whole Flight tab, for one), and the drawn panels are
easier to read. The lit half shows which one is on, and the deck remembers it. It is hidden on small and
vertical mounts, which always use the grid.

**MFD:** the four MFD arrows move the highlight from one cockpit screen to the next. Prev View and Next View
change what the highlighted screen shows, and the named keys (Self Status, Target Status, Scanning, Comms,
IFCS, Config, Diagnostics, Resource Net) jump straight to that view.

## Widget settings

| Setting | Default | Notes |
| --- | --- | --- |
| Star Citizen Folder | `C:/Program Files/Roberts Space Industries/StarCitizen/LIVE` | Folder that contains `Game.log`. |
| Log Source | Automatic | Automatic uses the tray app when it is running and iCUE's file watch otherwise. |
| Show Control Deck | On | Off shows only the telemetry panels. |
| Auto Switch Ship / On Foot | On | Flight keys when you take a seat, Ground keys in a ground vehicle, On Foot keys when you leave it. |
| Show Key Binds | On | The small key name in the corner of each key. Keys with no bind always show it. |
| Block Selectors | On | The bar on each slot that changes its block. Off locks the layout. |
| Text Size | Normal | Large and Extra large scale all text up by 12% and 24%. |
| Ship Maker Colors | On | The accent colour follows the manufacturer of your ship. |
| Combat Screen On Missile Lock | On | Opens the Combat screen by itself on a missile lock or a hit. |
| Animation | Full | Calm lowers the frame rate, Off draws a still starfield. |
| Rig Sensors | iCUE defaults | Which sensors feed the GPU and CPU readings. |
| Text, Accent, Background, Transparency | | Standard personalization. |

## The control deck

- Keys use the Star Citizen 4.10 default keyboard binds. If you rebound an action in game, the tray app
  reads your `actionmaps.xml` and uses your key instead. The bind is printed on each key.
- Keys marked **HOLD** in red or amber (eject, self destruct, emergency exit, jettison) only fire after you
  hold them for about a second.
- Brake, Boost, Push To Talk and the salvage nudges stay pressed for as long as your finger is down.
- Free Camera is marked **TAP**: one tap holds the key down (the key lights green and
  says **HELD**), the next tap lets it go. The tray app lets go of it by itself after 15 minutes or when the
  widget disconnects.
- **Repair All** can't take a keyboard key (Star Citizen drops any it is given), but it does take a joystick
  button. If the vJoy virtual joystick driver is installed, the
  key setup binds Repair All to a vJoy button and the tray app presses that button. Without vJoy, bind it to a
  button on your HOTAS in game.
- Presses only go to Star Citizen. If the game is not the focused window the tray app brings it forward
  first, and if the game is not running nothing is sent.

### Live state from the game

Star Citizen can stream its own state to programs on the same PC (CIG's telemetry, served on
`127.0.0.1:2942`). Verse Deck Link reads it whenever the game runs and the header shows **TEL** in green.
Keys then light up from what the game says, not from what was pressed last:

- A green bar along the top of a key means it is on in game: Flight Ready and the power toggles, gear,
  VTOL, decoupled, cruise, G-Safe, ESP, mining and salvage mode, doors and locks.
- Landing Gear and VTOL show where they are: the key turns green when the gear is down (VTOL on), flashes
  amber while it moves, and stays plain when it is up. A chip on the key says DOWN, LOWERING, RAISING or UP
  (ON / OFF for VTOL).
- VTOL also answers each press with SENT or FAILED. Many ships send no VTOL reading, or one that never changes, so
  the deck asks the game for VTOL on or VTOL off (not the toggle) and shows what it asked for. It follows the VTOL
  button on your stick too. Until the first press in a ship it may show nothing, and if you change VTOL some other
  way (the keyboard) it can be wrong until the next press. A reading that does change is always used instead.
- On the Suit panel the mobiGlas figure says SAFE, UNSAFE or HARSH (breathable, but extreme heat or cold), and the
  helmet keys turn green, red with caution stripes, or amber to match. The colour is about the air where you stand;
  the game does not report whether your helmet is on. With no reading the figure is grey.
- The SCM / NAV switch and the light, light amp and scan switches follow the game.
- The ticker shows your wallet balance, with the session's trade total in brackets.

The stream has to be switched on once: set the user environment variable `GRPC_CLIENT_SERVER_ENABLED` to
`true` and restart the RSI Launcher. From Star Citizen 5.0 also add these two lines to `user.cfg` in the game
folder (`LIVE`, `PTU`):

```
server.game.telemetry.enabled = 1
server.game.telemetry.debug.displayinfo = 1
```

From 5.0 the game also wants a passphrase from every program that reads it. In the game, open **Options >
Comms, FOIP, VR & Head Tracking** and set **Game Telemetry** to **Yes**. The game then makes a passphrase and
saves it in your profile, and Verse Deck Link reads it from there, so there is nothing to copy. If you set your
own with `server.game.telemetry.passphrase` in `user.cfg`, Verse Deck Link reads that instead. To paste one by
hand, put it in `telemetryPassphrase` in `%APPDATA%\VerseDeckLink\config.json`. If you click **Regenerate** in
the game, Verse Deck Link picks up the new one on its next try. The tray menu says when the game refused the
passphrase or none was found. Verse Deck Link never writes the passphrase to its log.

From 5.0 the game can also take key presses straight from Verse Deck Link. In the same options, set **Game
Telemetry Actions** to **Yes** (or add `server.game.telemetry.trigger.actions.enabled = 1` to `user.cfg`). A
deck key whose action the game lists, about 200 of them (Eject, Self Destruct, gear, coupled, SCM / NAV, power,
doors, quantum and more), is then pressed by the game itself. The game window does not need to be in front, and
the action does not need a keybind. If the game blocks the action, for example in a menu, the key flashes "the
game blocked it". Everything else, and hold, latch and multi-step keys, still goes through the keyboard as
before. A long-press key such as Self Destruct or quantum engage becomes one press, as in CIG's own StarDeck:
the deck's hold-to-confirm is the guard. To turn this off, untick **Press keys through the game when it allows
(5.0)** in the tray menu. The tray menu also shows how many actions the game takes, and `link.log` has a "game
action" line for each press.

CIG is still adding to it, so some states only arrive on PTU for now (quantum, lights, doors). On LIVE the deck
reads SCM / NAV from the cockpit warning panel data instead. Keys
the game does not report keep working as before. The tray menu shows whether telemetry is live.

### Keys the game ships without

Star Citizen has an action for each of these but gives none of them a key, so there is nothing for the deck
to press until they are bound: the 12 emotes, the 7 shield face keys, 13 MFD keys, 4 weapon keys (guns mode,
missile mode, staggered fire, arm fewer missiles) and the 2 ground vehicle door keys. Until then those keys
show **SET UP**.

While the game takes actions directly (5.0), a key without a keybind shows **DIRECT** and works as it is.

**Set up missing keys in Star Citizen...** in the tray menu binds them. With the game closed it adds the
keys to your `actionmaps.xml`. It shows the full list before it changes anything.

- It uses combos you would not press by hand: Right Ctrl, Right Alt or Left Alt with a numpad digit, and
  Right Ctrl or Right Alt with Insert, Home, End, Page Up or Page Down.
- It only adds keys to actions that have none, and never reuses a combo that is already taken.
- Nothing else in the file is changed.
- The old file is saved first in `%APPDATA%\VerseDeckLink\backups`.

You can also bind any of these yourself in the game's keybinding screen; the deck picks up whatever you
choose.

### Trade

**Trade** has its own full page (the Trade tab, or the Trade tile on Home), and there is also a small Trade
block you can pick into any slot. Both are worked out by Verse Deck Link.

Across the top of the page:

- **Ship:** Auto uses the ship you fly (or last flew with a cargo hold). Tap it to pick any cargo ship instead,
  by maker; its hold size sets how much a run carries.
- **From:** Here (where Game.log says you are), Anywhere, or a place picked by system, planet and station,
  city or outpost.
- **To:** Anywhere (the best place to sell), or a place picked the same way.
- **Swap** swaps From and To. **Reach** keeps runs inside one system, or lets them cross jump points.

Below that:

- **Best runs** for that choice, up to twelve (at most two per commodity): commodity, stock, both ends with
  where they are, distance, buy and sell price per SCU, how many SCU and what it costs, and the profit. Tap a
  run to lock both ends to it and see everything else worth carrying on that lane.
- **Markets** for the places picked: what From sells (and the best place in reach to sell each one), what it
  buys (and the cheapest place to get each one), and the same for To. Tap a row to jump to that other place.
- **Hold**, after you buy cargo: what you carry and the best places to sell it, with Clear hold.

The data comes from:

- **Prices** from [UEX](https://uexcorp.space), the community price site (no account needed). Prices refresh
  every 30 minutes while the game runs and are kept on disk, so the block still works offline with the last copy.
- **Where you are**, from `Game.log`: the station or town you open an inventory at, or the start point of a
  plotted route. Until one of those happens, From: Here asks where you are (pick a start instead).
- **Your wallet and ship** from the game's telemetry. The deck remembers the last ship with a cargo hold, since
  you trade on foot at the terminal.

The small block follows the page's choices. With an empty hold it shows the three best runs (one per commodity): profit, how many SCU (the
smallest of your hold, the terminal's stock and what you can afford), buy and sell price and distance. After a
commodity purchase it switches to the hold: what you bought and paid, and the three best places to sell it.
Selling takes it off again. A red or yellow tag shows a price UEX hasn't seen updated for days.

The game logs a purchase without the commodity's name, so the deck matches the price you paid against the
terminal's UEX prices. If cargo is lost (destroyed ship, a bug), tap **Clear hold** twice.

### Mining readout

The game reports nothing about mining, so Verse Deck Link reads the game's own screens with Windows' built-in
text recognition, and the drawn Mining panel (Industry tab) shows what it found:

- **Rock:** what the mining HUD's SCAN RESULTS panel says about the rock you point the laser at: the ore,
  difficulty, mass, resistance, instability, size in SCU and its three biggest materials with their quality.
  **Worth refined** is the rock's materials at the best UEX sell price in your system, before refining losses.
- **Hold:** the mining HUD's CARGO panel, as a fill bar.
- **Refinery:** a work order quote seen on a refinery terminal (station, method, cost, processing time) becomes
  a job when your wallet drops by that cost, and the panel counts down to when it is ready. Tap a finished job
  to clear it; tap a running one twice to remove it. Jobs are kept in `%APPDATA%\VerseDeckLink\mining.json`.

It only looks while the game is the window in front: the HUD while you sit in a mining ship (MOLE, Prospector,
Golem, ROC, Arrastra, Orion), the refinery terminal while you are on foot. It reads only the game's own panels,
so overlays such as SC Companion don't confuse it. Pictures are read in memory and never saved. Rocks with
many materials can take a few seconds to read completely; until then the value shows "Reading the scan".

Mining Mode, Switch Laser and Jettison Cargo are big stacked buttons on the left of the panel.

### Stick guard

Star Citizen numbers joysticks js1, js2 ... in the order Windows lists them, and that order can change when
a device is plugged in, swapped or updated. The binds stay under the old numbers, so a stick suddenly does
nothing. Loading a saved control profile in game can also wipe binds. Verse Deck Link watches for both:

- It keeps a record of every joystick bind per device, by the device's name rather than its number
  (`%APPDATA%\VerseDeckLink\sticks\LIVE.json`, one file per game folder). The first record is taken the
  first time it runs; after each session where nothing is wrong it is refreshed, so binds you change in game
  are kept.
- When the game starts it reads the order the game picked (from `Game.log`) and warns on the deck and in a
  tray balloon if a stick's binds are under another number, or if a stick is missing.
- It checks that Windows can see each stick.
- When the game exits, it moves the binds to the right number, puts back binds that were wiped, puts back
  per-stick settings such as inverted axes, and re-adds the deck's own keys. The old file is backed up first.
  Start the game again afterwards. Untick **Fix stick binds automatically** in the tray to stop automatic
  writes to joystick profiles, including cross-channel sync. Diagnostics still run; use **Check sticks...**
  to fix binds by hand.
- With automatic repair on, it keeps every game folder (LIVE, PTU, EPTU) in step. When
  the game reports its order at launch, the folders that aren't running are fixed straight away. Before
  launch, it reads the order the game will pick from DirectInput (checked every 10 seconds) and fixes every
  folder as soon as Windows renumbers the sticks, for example after a replug. It waits until every stick with
  binds is back, so a replug doesn't shuffle binds back and forth. If that order ever disagrees with what
  the game reports, the check before launch turns itself off until the next start. `--sync-sticks` does it once
  from the command line.
- After rebinding a lot on purpose, use **Save current stick binds as the good set** so a big change isn't
  taken for a wipe.

### Controls and hotkeys

**Controls and hotkeys...** in the tray menu opens a small window with the tray's own features and a hotkey
list. Changes apply at once and are kept in `%APPDATA%\VerseDeckLink\controls.json`.

- **Hotkeys.** Select a command, choose **Change...** and press either a key combo or a button on a stick.
  A keyboard hotkey works with the game in front, but the game no longer gets that combo, so the window warns
  if Star Citizen uses it. A stick button still reaches the game as well, and the window lists what the
  button does in game. Windows lets the tray see the first 32 buttons of each stick.
- **Auto afterburner.** While the stick is pushed past the engage point (95% forward unless you change it) for
  a moment (150 ms), it holds the game's afterburner key (Left Shift unless you rebound it). It lets go once
  the stick comes back below the release point (90%). The gap stops it flickering on and off at the edge. By
  default it watches whichever stick axis is bound to forward/back thrust; you can pick another stick and
  axis, and **Reverse** flips which end counts as forward. The **Stick now** meter shows the reading. It
  only acts with the game in front, and when telemetry is on, only in the pilot seat, not landed and not in
  quantum travel. It lets go while the deck presses a key, so deck combos never pick up a stray Shift. Turn it on or off
  with the checkbox, **Auto afterburner** in the tray menu, or a hotkey. The hotkey plays a short rising or
  falling tone.
- **Show location.** A hotkey for `/showlocation`, which apps such as Verse Guide read to update your
  position. It waits until you let go of the hotkey's Ctrl/Alt/Shift, opens chat with the game's chat key
  (Enter unless you rebound it), types `/showlocation` and presses Enter. It waits for any deck key that's in
  progress and only types with the game in front.

### Recording a session

**Record session** in the tray menu saves a play session for working out what the screen shows. It writes to
`%APPDATA%\VerseDeckLink\sessions\<date>_<time>\`:

- a full-screen JPEG of the game's monitor every 2 seconds, taken only while Star Citizen is the window in front;
- extra frames when `Game.log` reports something (seat, quantum, shop, commodity terminal, notification);
- a fast burst of about 4 frames a second for 8 seconds each time you press **Scroll Lock** (the game has no
  bind on it), for things that change quickly such as switching SCM to NAV;
- `game.log`, a copy of the whole log as it grows, and `events.txt`, which lists the log events and Scroll Lock
  presses next to the frames they caused.
- `telemetry.jsonl`, the game's live state (wallet, location, ship, mining or salvage mode, power and flight
  settings) with a timestamp, saved when it changes, so each frame can be matched to what the game reported.

An hour takes roughly 2 GB. Recording stops by itself when the disk has less than 5 GB free. Click the menu item
again to stop. `VerseDeckLink.exe --record` starts with recording on.

### Changing the keys

Right-click the tray icon and choose **Edit control deck (deck.json)**. Saving the file updates the widget
straight away.

```json
{
  "version": 3,
  "views": [
    { "id": "flight", "label": "Flight", "short": "FLT", "context": "ship", "groups": ["flt", "pwr", "tgt", "sys"], "pinned": ["emr"] }
  ],
  "groups": [
    { "id": "flt", "icon": "ship", "kind": "ship", "label": "Flight", "keys": [
      { "id": "flt.gear", "label": "Landing Gear", "icon": "gear", "sc": "v_toggle_landing_system", "keys": "n", "mode": "tap" }
    ] }
  ]
}
```

- A **view** is one tab. `context` is `ship`, `ground` or `foot` and decides which tab the auto switch picks.
  `groups` lists the block each slot starts with, left to right (`feed`, `nav`, `ops` and `rig` are the
  built-in data blocks). `pinned` blocks are always shown and cannot be swapped out. Blocks you pick on the
  widget are kept separately in `layout.json`; if you change a view's `groups` here, your picks for that tab
  are dropped.
- A **group** is one block. Twelve keys make a block four wide and three high. `kind` is `ship` or `foot`
  and only sets its colour in the block list.
- A **key**: `sc` is the game's action name (used to pick up your rebinds), `keys` is the fallback combo such
  as `ralt+r`, `mode` is `tap`, `long` (with `holdMs`) or `hold`, `confirm: true` adds the hold-to-confirm
  guard, `tone` is `go`, `warn` or `bad`. For an action with no default key, `map` (its action map) and
  `suggest` (a combo) let the key setup bind it. `seq` runs a small macro, for example
  `[{ "keys": "f1" }, { "wait": 400 }, { "keys": "f2" }]`.

## What the log can and cannot tell you

Star Citizen 4.10 no longer writes kills, damage or your wallet balance to `Game.log`, so there is no kill
feed and the aUEC total counts only what passes through trade terminals, shops and player transfers. Ship
state such as gear down or shields up is not logged either; that comes from the game's telemetry instead (see
Live state from the game).

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Status bar stays on "Awaiting telemetry" | Check the folder setting and that file access is allowed for the widget in iCUE. Or run Verse Deck Link, which reads the log itself. |
| Ticker says LINK OFFLINE | Start `VerseDeckLink.exe`. Check that the localhost permission is allowed in iCUE. |
| A key does nothing in game | The key shows the bind it sends. If it says UNBOUND, bind the action in game or set `keys` in `deck.json`. |
| Keys say SET UP | Close the game and run **Set up missing keys in Star Citizen...** from the tray menu. |
| Set-up keys stopped working after a patch or a keybind reset | The game replaced your keybinds. Run the key setup again. |
| A stick stopped working | Close the game. The stick guard fixes the binds when the game exits; or use **Check sticks...** in the tray menu. |
| The block I picked is gone after a restart | Run Verse Deck Link; it is what stores the layout. |
| Keys reach the wrong window | Leave **Test mode** unticked in the tray menu. |
| Text is too small | Set **Text Size** to Large or Extra large in the widget settings. |
| Something else | `%APPDATA%\VerseDeckLink\link.log` records connections and every key sent. |

## Privacy and safety

- The widget makes no internet requests. Its only connection is to the tray app on the same PC.
- Verse Deck Link reads `Game.log` and `actionmaps.xml`, and sends ordinary keyboard and mouse input, the
  same way a macro keyboard does. It does not read or change game memory.
- The only game file it ever writes is `actionmaps.xml`: when you run key setup or manually fix or sync
  joystick binds, or when the stick guard repairs binds automatically. Automatic repairs can run before
  launch, at launch in other installed channels, or after exit. Each write saves a backup first.
- It can press buttons on a vJoy virtual joystick, for the few actions the game won't bind to a key.
- It reads your sticks (axes and buttons) for hotkeys and auto afterburner, next to the game. It never
  hides a stick from the game or changes what the game reads.
- For the Trade block it downloads public price, terminal and vehicle lists from UEX (api.uexcorp.space). It
  sends nothing about you: no name, location or wallet.
- It also reads Star Citizen's own telemetry stream, which the game serves on this PC only
  (`127.0.0.1:2942`), and sends the parts the deck shows to the widget.
- The mining readout reads the screen while Star Citizen is the window in front, the same way, and keeps no
  pictures.
- Session recording only happens when you turn it on. It reads the screen like any screen recorder, keeps
  everything on this PC and uploads nothing.
- It refuses connections from web pages, so a site open in your browser cannot press keys.
- Not affiliated with Cloud Imperium Games, Roberts Space Industries, Corsair or Elgato.

## Building from source

The source is in `widget/VerseDeck` and `companion/src`.

```
cd tools; npm install; cd ..
node dev/gen-companion-res.js
powershell -ExecutionPolicy Bypass -File companion/build.ps1
powershell -ExecutionPolicy Bypass -File dev/make-dist.ps1 -Version 1.8.0
```

- `npm install` fetches Corsair's widget packager. It is only needed once.
- `gen-companion-res.js` copies the deck and the log markers from the widget into the tray app, so run it
  after changing `deckdata.js` or `parser.js`.
- The companion is a .NET 10 Windows app (`companion/VerseDeckLink.csproj`). Building it needs the .NET 10 SDK;
  running it needs the .NET 10 Desktop Runtime (x64). `build.ps1` publishes one `VerseDeckLink.exe` into `companion/`.
- `make-dist.ps1` writes the widget, the tray app, this README, the MIT license and a source zip to `dist/`.
- `dev/make-screenshots.ps1` retakes the pictures in `docs/images` from the widget's demo mode.

Tests:

```
powershell -ExecutionPolicy Bypass -File dev/run-companion-test.ps1 -Mode testmode
powershell -ExecutionPolicy Bypass -File dev/run-companion-test.ps1 -Mode focus
powershell -ExecutionPolicy Bypass -File dev/run-widget-link-test.ps1
```

The tray app runs in dry-run mode in all three, so no keys are pressed. The last one drives the widget in
headless Edge against the tray app on port 47823, so quit Verse Deck Link first.

On Windows, the joystick launch regression test uses disposable LIVE, PTU, and EPTU profiles. Run both
settings without starting the tray app or game:

```
dotnet run --project dev/stick-sync-test -- false
dotnet run --project dev/stick-sync-test -- true
```

`dev/fixtures/demo_game.log` is the example log from
[sc-log-tracker](https://github.com/DefaultHahn/sc-log-tracker) (MIT licence).

## Licence

Verse Deck and Verse Deck Link are released under the [MIT licence](LICENSE).

Star Citizen is a trademark of Cloud Imperium Rights LLC. This is a fan-made tool, not affiliated with or
endorsed by Cloud Imperium Games.
