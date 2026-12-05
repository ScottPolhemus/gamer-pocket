# Gamer Pocket

A pocket-sized Game Boy / Game Boy Color player for the web: an installable,
offline-capable PWA with touch, mouse and keyboard controls.

Bring your own ROMs. They're stored on your device (IndexedDB), along with
battery saves and an automatic save state whenever you pause or leave the page.

## Features

- Play `.gb` / `.gbc` ROMs; games stay in an on-device library
- Tap the screen to pause; the game is saved and restored on your next visit
- Battery saves persist automatically; import/export `.sav` files
- Multi-touch on-screen controls (slide between buttons, press diagonals),
  mouse, and keyboard
- 11 colour themes (also used for the home-screen icon), optional LCD grid
- Works offline once loaded; installable to the home screen

### Keyboard

| Game Boy | Keys                            |
| -------- | ------------------------------- |
| D-pad    | Arrow keys, WASD                |
| A        | X, L, Space, Alt, `'`, `/`, `,` |
| B        | Z, K, M, `;`, `.`, Ctrl, Meta   |
| Start    | Enter                           |
| Select   | Shift                           |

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
```

To deploy under a sub-path (e.g. GitHub Pages), set `BASE_PATH`:
`BASE_PATH=/gamer-pocket/ npm run build`.

The e2e tests use a tiny test ROM generated in code
(`tests/fixtures/testRom.ts`), so no copyrighted ROMs are needed.

## Architecture

```
 main thread                                       emulator worker
 ┌──────────────────────────────────────┐          ┌───────────────────────────┐
 │ React UI (src/ui)                    │          │ emulator.worker.ts        │
 │   ↕ useSyncExternalStore             │          │   frame loop (rAF)        │
 │ PlayerController (src/player)        │  RPC     │   EmulatorCore ◄─ BinjgbCore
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
  - `binjgb/BinjgbCore.ts` is the implementation backed by
    [binjgb](https://github.com/binji/binjgb).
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

### The emulator core

binjgb is a small, fast, cycle-accurate C emulator (MIT). Game Boy Color
colours use its Gambatte/Gameboy-Online colour curve, matching the original app. It's vendored as a git
submodule (`native/binjgb`, pinned) and compiled to a self-contained 92 KB
WebAssembly module with **plain clang and no Emscripten**:

- `native/gamer_pocket.c` is a small exported C API (`gp_*`) tailored to
  `BinjgbCore`. For example, it drains audio into float32 on every call.
- `native/libc/` is a minimal freestanding libc (allocator, `memcpy` via
  bulk-memory instructions, etc.).
- The resulting `.wasm` has **no imports and no JS glue**, so it runs anywhere
  (worker, worklet, Node) and loads with a plain `WebAssembly.instantiate`.

The built module is committed (`src/emulator/binjgb/binjgb.wasm`), so app
development needs no C toolchain. To rebuild it (clang 18+ with `wasm-ld`):

```sh
git submodule update --init native/binjgb
npm run build:wasm
```

CI verifies the committed binary is reproducible from the pinned sources.

To try a different core, implement `EmulatorCore` and return it from
`src/emulator/worker/cores.ts`. Save states are tagged with the core's `id`
(their format is core-specific); battery saves are portable.

### Storage

IndexedDB database `gamer-pocket-library`:

| Store        | Key     | Contents                               |
| ------------ | ------- | -------------------------------------- |
| `games`      | SHA-256 | title, CGB flag, battery flag, size, … |
| `roms`       | SHA-256 | ROM bytes                              |
| `saveRam`    | game id | battery-backed cartridge RAM (`.sav`)  |
| `saveStates` | game id | core id, state, PNG screenshot         |

Games are keyed by the SHA-256 of their ROM: a content address that is
identical across devices and deployments. Settings live in localStorage.

On first run, ROMs and battery saves from the previous version of the app (the
Gameboy-Online prototype) are imported automatically. Its freeze states belong
to a different emulator and can't be carried over.

## Embedding (planned)

The goal is to publish embeddable web tiles (e.g. on the AT Protocol) that
run the emulator with a built-in public-domain ROM. The current design keeps
that path open:

- **No cross-origin isolation needed.** Audio uses MessagePorts rather than
  `SharedArrayBuffer`, so the player works inside third-party iframes without
  COOP/COEP headers.
- **Framework-agnostic core.** `EmulatorHost` and `PlayerController` don't
  depend on React; a minimal embed entry point can reuse them directly.
- **Content-addressed ROMs.** SHA-256 game ids line up with content-addressed
  blobs (AT Protocol blob CIDs use SHA-256), and catalog downloads are
  verified against them.
- **Built-in games.** `src/player/catalog.ts` lists ROMs that ship with a
  deployment (downloaded on first play, hash-verified). It's empty for now:
  only add ROMs you have the right to distribute.
- **Isolated storage.** `GameLibrary.open(name)` takes a database name, so an
  embed can keep its saves separate.

## Known limitations

- The MBC3 real-time clock (e.g. Pokémon Gold/Silver) follows emulated time,
  not wall-clock time, and is only persisted in save states.
- binjgb describes its Game Boy Color support as "hacky-but-passable" (its DMG
  emulation is cycle-accurate). Super Game Boy borders aren't shown.
- Gamepads aren't supported yet.

## Credits

- [binjgb](https://github.com/binji/binjgb) by Ben Smith (MIT)
- Icons from [Material Icons](https://fonts.google.com/icons) (Apache 2.0)
