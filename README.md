# Gamer Pocket

A pocket-sized Game Boy / Game Boy Color player for the web: an installable,
offline-capable PWA with touch, mouse and keyboard controls.

Bring your own ROMs. They're stored on your device (IndexedDB), along with
battery saves and an automatic save state whenever you pause or leave the page.

## Features

- Play `.gb` / `.gbc` ROMs; games stay in an on-device library
- Tap the screen to pause; the game is saved and restored on your next visit.
  It's also saved every 15 seconds while you play, and whenever you switch
  away
- Menus fill the Game Boy screen and scale with it: a game library, a pause
  menu with a large Resume button, and Settings, each scrolling within the
  screen when it doesn't fit. From the pause menu, Change Game opens the
  library, whose Back button returns to the game you were playing
- Battery saves persist automatically; import/export `.sav` files, or full
  `.gpsave` files (the battery save and the paused game, which resume right
  where they were saved, in the app or a web tile)
- Each game can also be published as a [web tile](#web-tiles) on the AT
  Protocol, with its ROM built in; players can continue in the app where
  they left off
- Multi-touch on-screen controls (slide between buttons, press diagonals),
  mouse, keyboard and gamepads
- 11 colour themes (also used for the home-screen icon), optional LCD grid
- Frame blending (SameBoy, on by default): each frame is mixed with the
  last, as on a real Game Boy's slow LCD, so flickering sprites and
  alternating-frame transparency look as intended
- Accessories, using the device's own hardware (SameBoy):
  - **Tilt** cartridges (MBC7: Kirby Tilt 'n' Tumble, Command Master) read
    the phone's motion sensor; with no sensor, the mouse tilts the screen
    toward it, and a gamepad's right stick tilts it too
  - the **Game Boy Camera** sees the front or back camera
  - the **Game Boy Printer** is always connected: printouts are kept on the
    device, to share, save or delete
- **Rumble** cartridges (MBC5 + Rumble: Pokémon Pinball, Perfect Dark, ...)
  shake the gamepad, or the phone itself (SameBoy and mGBA)
- Runs on [SameBoy](https://sameboy.github.io); the app can also be built
  with [binjgb](https://github.com/binji/binjgb) or [mGBA](https://mgba.io)
  (see [The emulator cores](#the-emulator-cores))
- Works offline once loaded; installable to the home screen

### Accessories

Games with a tilt sensor or camera in the cartridge always run on SameBoy,
whichever core the app is built with; the printer is only available on
SameBoy.

- **Tilt.** The pose the device is in when play starts or resumes counts as
  level, so hold it comfortably and pause/resume to recentre. On iOS the
  first tap on Start or Resume asks for motion access.
- **Camera.** The camera is on only while the game is playing; pausing turns
  it off. The pause menu's Camera button switches between the front camera
  (mirrored, the default), the back camera, and none (the sensor then sees noise, as SameBoy does with no
  camera).
- **Printer.** A printout ends when the game feeds the paper after printing,
  after 10 seconds without printing, or when the game is closed or hidden.
  The Printouts button in the library and pause menu (shown once something
  has printed) lists them. Because the printer is always on the link port, games see it as a
  link partner. (It's connected when a game first uses the link port, so
  games that never do run at full speed.)

### Rumble

Games with a rumble motor in the cartridge vibrate every connected gamepad
that supports it (the Gamepad API's dual-rumble effect, in Chromium-based
browsers and Safari), at the strength the game runs the motor. With no such
gamepad, the device vibrates instead where the browser allows it (Android);
its motor can't vary its strength, so weaker rumbles are shorter pulses. The
motor stops whenever the game is paused or hidden. The binjgb core doesn't
emulate the motor, so rumble needs SameBoy (the default) or mGBA.

Settings has a switch to turn rumble off, shown only where rumble can be
felt: while a gamepad is connected, or on a touch device with the Vibration
API (desktop Chrome has the API but no motor, so it doesn't count). It's
hidden in builds with binjgb.

### Keyboard

| Game Boy | Keys                            |
| -------- | ------------------------------- |
| D-pad    | Arrow keys, WASD                |
| A        | X, L, Space, Alt, `'`, `/`, `,` |
| B        | Z, K, M, `;`, `.`, Ctrl, Meta   |
| Start    | Enter                           |
| Select   | Shift                           |

In the menus, keys work as they do on any web page instead: Tab and
Shift+Tab move between controls, Enter or Space presses one (or turns an
Off/On switch over), and the arrow keys move to the nearest control that
way (among the colours, left and right change it). Switches also turn over
with a tap anywhere on them, or a swipe: right for on, left for off.

### Gamepads

Any controller the browser supports through the Gamepad API (Xbox,
PlayStation, Switch Pro, MFi and most USB/Bluetooth pads) works alongside
the on-screen controls. Browsers only reveal a controller once a button is
pressed with the page open. Face buttons map by position, like the Game
Boy's own:

| Game Boy | Gamepad (standard layout)                              |
| -------- | ------------------------------------------------------ |
| D-pad    | D-pad, left stick                                      |
| A        | Right or top face button (Xbox B/Y, PlayStation ○/△)   |
| B        | Bottom or left face button (Xbox A/X, PlayStation ✕/□) |
| Start    | Start / Options / +                                    |
| Select   | Back / Share / −                                       |
| Tilt     | Right stick (tilt cartridges)                          |

### Menus with the controls

The on-screen controls and gamepads also work the menus. The first press of
any button shows a glowing blue focus ring; the D-pad moves it to the
nearest control in that direction (hold to repeat), and A presses that
control when released. B, Start and Select do nothing in the menus.
Touching or clicking the menu hides the ring again. Browsers don't count a
gamepad press as a user gesture, so a few actions still need a tap or click:
choosing a file (Add ROM File, Import Save File) and sharing a printout.

## Development

Requires Node.js 22.12+ (see `.nvmrc`).

```sh
npm install
npm run dev          # dev server
npm run build        # type-check and production build (dist/)
npm run preview      # serve the production build
npm run lint         # ESLint (type-aware)
npm run format       # Prettier
npm test             # unit tests (Vitest)
npm run test:e2e     # end-to-end tests (Playwright; builds and serves the app)
npm run bench        # emulator core benchmarks (see bench/README.md)
npm run tile:build -- tiles/my-game/tile.json    # build a web tile (see Web tiles)
npm run tile:preview -- tiles/my-game/tile.json  # build it and try it in a local tile host
npm run tile:publish -- tiles/my-game/tile.json  # build it and publish it with atile
```

### Deployment

Every push to `main` that passes CI is published to
[gamer-pocket.polhem.us](https://gamer-pocket.polhem.us): the `deploy` job in
`.github/workflows/ci.yml` builds the app and deploys it straight to GitHub
Pages. In the repository's Pages settings, the source is "GitHub Actions" and
the custom domain is `gamer-pocket.polhem.us`.

To deploy under a sub-path instead, set `BASE_PATH`:
`BASE_PATH=/gamer-pocket/ npm run build`.

The e2e tests use a tiny test ROM generated in code
(`tests/fixtures/testRom.ts`), so no copyrighted ROMs are needed.

## Architecture

```
 main thread                                       emulator worker
 ┌──────────────────────────────────────┐          ┌───────────────────────────┐
 │ React UI (src/ui)                    │          │ emulator.worker.ts        │
 │   ↕ useSyncExternalStore             │          │   frame loop (rAF)        │
 │ PlayerController (src/player)        │  RPC     │   EmulatorCore ◄─ WasmCore
 │   state machine, library, lifecycle  ├─────────►│   OffscreenCanvas render  │
 │ EmulatorHost (src/emulator)          │          │   SRAM change detection   │
 │ GameInput (src/input)  ── buttons ──►│          └─────────────┬─────────────┘
 │ GameLibrary (IndexedDB)              │                        │ samples (MessagePort)
 └──────────────────────────────────────┘          ┌─────────────▼─────────────┐
                                                   │ AudioWorklet ring buffer  │
                                                   └───────────────────────────┘
```

- **`src/emulator/`**: framework-agnostic emulation.
  - `types.ts` defines **`EmulatorCore`**, the abstraction every core
    implements (load ROM, advance time, frame buffer, audio, buttons, battery
    RAM, save states). Nothing above it knows which emulator is in use.
  - `cores/WasmCore.ts` implements it for all three bundled cores, which are
    compiled to WebAssembly with the same C API.
  - `worker/` runs the core off the main thread, rendering straight to an
    `OffscreenCanvas` and streaming audio straight to the worklet, so React
    renders and input handling never stall emulation.
  - `EmulatorHost.ts` is the main-thread handle: a typed RPC client for the
    worker, plus the screen canvas and audio output.
- **`src/player/`**: `PlayerController` (game session state machine: select,
  start, pause/save, resume, restart, battery saves, auto-save when the page
  is hidden), `GameLibrary` (IndexedDB) and the built-in game `catalog.ts`.
- **`src/input/`**: control layout, hit-testing and keyboard map; `GameInput`
  turns Pointer Events and keys into a joypad mask.
- **`src/ui/`**: React components; CSS Modules with theme colours derived via
  CSS relative colour syntax.

### The emulator cores

All three cores are vendored as pinned git submodules and compiled to
self-contained WebAssembly modules with **plain clang and no Emscripten**:

| Core                                      | License | Module (brotli) | Notes                                                                                 |
| ----------------------------------------- | ------- | --------------- | ------------------------------------------------------------------------------------- |
| [SameBoy](https://sameboy.github.io)      | Expat   | 49 KB           | Default. The most accurate, especially for Game Boy Color; wall-clock real-time clock |
| [binjgb](https://github.com/binji/binjgb) | MIT     | 22 KB           | Smallest and fastest (suits embeds); Gambatte colour curve (matches the original app) |
| [mGBA](https://mgba.io) (GB core only)    | MPL-2.0 | 45 KB           | Accurate; wall-clock real-time clock; the route to Game Boy Advance support           |

- `native/sameboy_wrapper.c`, `native/gamer_pocket.c` (binjgb) and
  `native/mgba_wrapper.c` export the same small C API (`gp_*`) that
  `WasmCore` binds to. For example, they drain audio into float32 on every
  call; mGBA's 131 kHz output goes through its own windowed-sinc resampler.
- `native/libc/` is a minimal freestanding libc (allocator, `memcpy` via
  bulk-memory instructions, string functions, `sin`/`cos`/`exp`/`log`/`pow`,
  etc.).
- The resulting `.wasm` files have **no imports and no JS glue**, so they run
  anywhere (worker, worklet, Node) and load with a plain
  `WebAssembly.instantiate`. Each is fetched only when first used.

The built modules are committed (`src/emulator/cores/*.wasm`), so app
development needs no C toolchain. To rebuild them (clang 18+ with `wasm-ld`):

```sh
git submodule update --init native/sameboy native/binjgb native/mgba
npm run build:wasm            # or: npm run build:wasm -- sameboy
```

CI verifies the committed binaries are reproducible from the pinned sources.
See [bench/README.md](bench/README.md) for speed, size and load-time benchmarks of the three cores.

The app uses SameBoy. To build it with another core, set the `VITE_CORE`
environment variable to the core's `id` (`sameboy`, `binjgb` or `mgba`);
any other value fails the build:

```sh
VITE_CORE=binjgb npm run build
```

Frame blending is on by default, on cores that support it (SameBoy). To
build without it, set `VITE_FRAME_BLENDING=false` (`true` or `false`; any
other value fails the build).

Save states are tagged with the core's `id` (their format is
core-specific), so a game saved under one build resumes on the core that
saved it. Battery saves are portable between cores and other emulators.
The end-to-end tests build and serve the app once per core.

To add a core, implement `EmulatorCore`, add it to `CORES` in
`src/emulator/types.ts` and register it in `src/emulator/worker/cores.ts`.

### Accessories

`src/sensors/` turns device sensors into accessory input on the main thread:
`TiltSensor` (DeviceOrientationEvent, with the maths in `tilt.ts`) and
`CameraFeed` (getUserMedia, cropped and reduced to the camera's 128×112
luminance). `PlayerController` starts them only while a game whose cartridge
has the sensor is running and visible, and they reach the worker as
fire-and-forget messages like the joypad. In the other direction, printed
strips arrive as worker events; `PrinterTray` joins them into pages and
stores them as PNGs. In C, `native/sameboy_wrapper.c` exposes SameBoy's
accelerometer, camera and printer through optional `gp_*` exports, so the
other cores need no stubs.

### Storage

IndexedDB database `gamer-pocket-library`:

| Store        | Key     | Contents                               |
| ------------ | ------- | -------------------------------------- |
| `games`      | SHA-256 | title, CGB flag, battery flag, size, … |
| `roms`       | SHA-256 | ROM bytes                              |
| `saveRam`    | game id | battery-backed cartridge RAM (`.sav`)  |
| `saveStates` | game id | core id, state, PNG screenshot         |
| `printouts`  | auto    | game, PNG of the printed page, date    |

Games are keyed by the SHA-256 of their ROM: a content address that is
identical across devices and deployments. Settings live in localStorage.
Web tiles use a database of their own (`gamer-pocket-tile-<id>`) and keep
their settings in memory.

On first run, ROMs and battery saves from the previous version of the app (the
Gameboy-Online prototype) are imported automatically. Its freeze states belong
to a different emulator and can't be carried over.

## Web tiles

A game can be published as a [web tile](https://webtil.es): a small,
self-contained web app stored in an AT Protocol account (like a Bluesky
account) and shown by apps that support tiles. One tile plays one game:
its ROM, the player (with SameBoy, whatever core the app is built with)
and settings chosen by the publisher. **Only publish ROMs you're free to
share** (public domain or openly licensed homebrew); publishing a tile
republishes its ROM.

### A tile's config

Each tile has a config file, e.g. `tiles/my-game/tile.json` next to its ROM:

```json
{
  "name": "My Game",
  "description": "A short description for the tile's card (up to 300 characters).",
  "rom": "my-game.gb",
  "license": "Public domain (CC0 1.0)",
  "publisher": "did:plc:…",
  "settings": { "color": "teal", "screenFilter": "lcd", "rumble": true },
  "frameBlending": true,
  "banner": { "seconds": 6, "press": [{ "at": 3, "buttons": ["start"] }] }
}
```

- `name`, `description`, `rom`, `license` and `publisher` are required.
  `publisher` is the account the tile is published to, as a DID or a handle
  (a handle is looked up when the tile is built). The app downloads the ROM
  from that account when a player continues there.
- `settings` are the tile's settings, fixed for its players: `color` (one of
  the 11 theme colours, e.g. `rebeccapurple`, `teal`, `black`),
  `screenFilter` (`lcd` or `none`), `rumble`, `muted` and `camera` (`user`,
  `environment` or `off`). Unset ones take the app's defaults.
- `frameBlending` (default `true`).
- `banner` is the card's 16:9 image: a `.png` or `.jpg` file, or (the
  default) a picture of the game's screen after `seconds` of play, in a
  Game Boy of the tile's colour; `press` holds buttons for a moment at given
  times, e.g. Start at the title screen.
- `appUrl` is the app that "Continue in Gamer Pocket" opens (default
  `https://gamer-pocket.polhem.us/`), and `sizing` the size the tile asks
  for, in CSS pixels (default 400×680, at least 320×600; see the
  [manifest's `sizing`](https://dasl.ing/tiles.html)).

`npm run tile:build -- tiles/my-game/tile.json` builds it into
`dist-tiles/my-game/`, checking the config first: the player's page and
assets, the ROM, `icon.png`, the banner, `credits.txt` and the
`manifest.json` that `atile` publishes it with. `npm run tile:preview -- …`
also serves it in a local stand-in for a tile host: in a sandboxed iframe
on another origin, with the headers the tiles spec gives tiles.

### Publishing

Tiles are published with [`atile`](https://www.npmjs.com/package/@dasl/atile)
(fetched with `npx`). Sign in once with an
[app password](https://bsky.app/settings/app-passwords):

```sh
npx @dasl/atile login my-handle.example.com
npm run tile:publish -- tiles/my-game/tile.json
```

`atile` lists the files and asks before uploading them (as blobs in the
account, readable by anyone), then prints the tile's address,
`at://did:…/ing.dasl.masl/<rkey>`; it's shown at
`https://appmosphe.re/@<handle>/<rkey>`. Publishing the same tile again
updates it (`atile publish -s`).

### In the tile

The tile is the app's player with fewer menus: Play or Resume, Restart,
Manage Save, Printouts and the camera switch where the game has them, and
**Continue in App**. Settings can't be changed in the tile: its Settings
page shows them and suggests continuing in the app, where players choose
their own. SameBoy's accessories work as in the app, as far as a tile's
host allows: hosts usually refuse the camera (the Game Boy Camera then sees
noise) and motion sensors (the mouse or a gamepad's right stick tilt
instead).

Tiles start with empty storage each time they're opened, so a game's
progress lasts only while its tile is open. Manage Save exports it as a
full save file, which the tile, or the app, can import later, and imports
`.sav` battery saves.

### Continuing in the app

**Continue in App** opens the app with the game's full save in the link
(after `#continue=`; the fragment never reaches the server). The app adds
the game to the library, downloading its ROM from the publisher's account
(`com.atproto.sync.getBlob`; the blob's CID is the ROM's SHA-256, which is
also the game's id here, so the download is checked against it), then
shows the game paused where it was left. If the library already has a save
for the game, the app asks before replacing it. The link holds the
compressed save: 13 KB for the test ROM, more for games using more of
their RAM. Being on SameBoy in both places, the saved game itself carries
over, not just the battery save.

### How it fits together

- `src/tile/` is the tile's entry point and menus; `src/config.ts` reads
  the tile's config (`TILE`), which the build defines as `__TILE__` (null
  in the app).
- `scripts/tile.ts` builds (with Vite, leaving out the other cores),
  previews (`scripts/tile/host.ts`) and publishes tiles.
- `src/player/saveFile.ts` is the full save format and
  `src/player/handoff.ts` the link; `src/player/atproto.ts` resolves the
  publisher's data server and downloads the ROM.
- **No cross-origin isolation needed.** Audio uses MessagePorts rather
  than `SharedArrayBuffer`, so the player works in a tile's sandboxed
  iframe without COOP/COEP headers.

## Known limitations

- SameBoy runs from small stand-in boot ROMs written for this app rather than
  its own boot ROMs, which need an assembler this build doesn't use. So
  there's no boot animation, and a few test ROMs that check the exact state
  the real boot ROM leaves behind fail.
- With binjgb, the MBC3 real-time clock (e.g. Pokémon Gold/Silver) follows
  emulated time, not wall-clock time, and is only persisted in save states.
  SameBoy and mGBA follow the wall clock and store it in battery saves (the
  48-byte footer shared with VBA-M and BGB), so a save carries its clock
  between them.
- On displays refreshing at (a multiple or fraction of) 60 Hz, games run 0.46%
  fast so that every Game Boy frame is shown for the same time (a Game Boy
  shows 59.73 frames a second; see `FramePacer`), raising music by 8 cents.
  Other displays (e.g. 90 or 144 Hz) get exact real time. Real-time clocks
  on SameBoy and mGBA follow the wall clock, so aren't affected; binjgb's
  runs as fast as the game.
- binjgb describes its Game Boy Color support as "hacky-but-passable" (its DMG
  emulation is cycle-accurate). Super Game Boy borders aren't shown.
- mGBA has no colour correction for Game Boy Color games here (colours are
  raw RGB555), so they look more saturated than on binjgb.
- binjgb and mGBA aren't wired to accessories, so the printer doesn't work
  on them (tilt and camera games switch to SameBoy instead).
- With SameBoy's printer emulation, each line of printer margin is one row of
  blank paper, as in SameBoy's own apps, and the print darkness setting is
  ignored.

## Credits

- [SameBoy](https://sameboy.github.io), Copyright © 2015–2026 Lior Halphon
  (Expat license; source in `native/sameboy`, unmodified, built by
  `native/build.sh`)
- [binjgb](https://github.com/binji/binjgb) by Ben Smith (MIT)
- [mGBA](https://mgba.io), Copyright © 2013–2026 Jeffrey Pfau (MPL-2.0; source in
  `native/mgba`, unmodified, built by `native/build.sh`)
- Icons from [Material Icons](https://fonts.google.com/icons) (Apache 2.0)
