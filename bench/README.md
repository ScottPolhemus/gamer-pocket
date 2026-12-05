# Core benchmarks: binjgb vs mGBA

Both cores are built by `native/build.sh` with the same toolchain (clang 18,
wasm32, LTO, no Emscripten) and driven through the same `WasmCore` class and
the same frame step as the app's emulator worker: set buttons, advance one
frame, drain audio (resampled to 48 kHz float32), read the frame buffer.

```sh
npm run bench                                  # Node
npm run build && npm run bench:browser         # Chromium: speed, core load, app load
```

Raw results: [`results/node.json`](results/node.json),
[`results/chromium.json`](results/chromium.json). Measured on Dec 5, 2026, on a
4-vCPU Intel Xeon @ 2.30 GHz (cloud VM), Node 22.23 and Chromium 158.

## Summary

|                                           | binjgb (default)                             | mGBA                            |
| ----------------------------------------- | -------------------------------------------- | ------------------------------- |
| Module, brotli / gzip / raw               | **21.6** / 26.6 / 92.5 KB                    | 45.1 / 54.2 / 148.5 KB          |
| Time per frame (Chromium worker, 5 ROMs)  | **0.27–0.44 ms**                             | 0.51–0.93 ms                    |
| Speed vs. real time                       | **38–62×**                                   | 18–33×                          |
| Cold core load, slow 4G + 4× CPU slowdown | **283 ms**                                   | 418 ms                          |
| Cold core load, broadband                 | **31 ms**                                    | 40 ms                           |
| Accuracy                                  | DMG cycle-accurate; CGB "hacky-but-passable" | Strong DMG and CGB              |
| MBC3 real-time clock                      | Emulated time only                           | **Wall clock, saved in `.sav`** |

Both run far faster than real time, so either is viable everywhere. binjgb
is about 2× cheaper per frame and half the download. mGBA is the more
accurate emulator, and the only one with a wall-clock RTC.

## Emulation speed

Mean wall time per emulated frame (1,800 frames after a 300-frame warm-up,
median of 3–5 runs; the frame budget at 60 Hz is 16.7 ms):

| ROM                                   | binjgb, Chromium | mGBA, Chromium | binjgb, Node | mGBA, Node |
| ------------------------------------- | ---------------: | -------------: | -----------: | ---------: |
| Porklike (GB Studio game, DMG)        |   0.292 ms (57×) | 0.608 ms (28×) |     0.259 ms |   0.574 ms |
| blargg cpu_instrs (CPU-bound, CGB)    |   0.441 ms (38×) | 0.933 ms (18×) |     0.421 ms |   0.891 ms |
| dmg-acid2 (PPU test, DMG)             |   0.269 ms (62×) | 0.518 ms (32×) |     0.226 ms |   0.508 ms |
| cgb-acid2 (PPU test, CGB)             |   0.269 ms (62×) | 0.512 ms (33×) |     0.225 ms |   0.512 ms |
| Test ROM (tight loop, constant audio) |   0.292 ms (57×) | 0.711 ms (24×) |     0.275 ms |   0.749 ms |

On a phone with a 4× slower CPU (Lighthouse's mobile assumption; an
estimate, not measured), the worst case would be about 1.8 ms (binjgb) and
3.7 ms (mGBA) per frame: 11% and 22% of the frame budget.

### Where mGBA's time goes

Most of the gap is audio, not emulation. mGBA's Game Boy APU outputs
131,072 Hz, which the wrapper resamples to 48 kHz with mGBA's own
windowed-sinc filter (as its desktop frontends do). binjgb generates samples
at the output rate directly. Swapping in mGBA's cheap cosine interpolator
(Node, ms per frame):

| ROM        | binjgb | mGBA (sinc, shipped) | mGBA (cosine) |
| ---------- | -----: | -------------------: | ------------: |
| Porklike   |  0.262 |                0.587 |     **0.243** |
| cpu_instrs |  0.446 |                0.931 |         0.595 |
| Test ROM   |  0.260 |                0.716 |         0.402 |

So mGBA's emulation itself costs about the same as binjgb's (0.9–1.6×). The
sinc filter stays because it sounds better (cosine interpolation aliases).
If mGBA ever needs to be cheaper, the place to look is the resampler: a
narrower filter, or resampling in the AudioWorklet.

## Size

| Module                    |       Raw |  gzip -9 | brotli -q 11 |
| ------------------------- | --------: | -------: | -----------: |
| **binjgb, -O3 (shipped)** |  92,522 B | 26,578 B | **21,649 B** |
| binjgb, -Os               |  73,775 B | 21,139 B |     17,781 B |
| mGBA, -O3                 | 228,776 B | 73,991 B |     57,400 B |
| **mGBA, -Os (shipped)**   | 148,468 B | 54,242 B | **45,143 B** |

`-Os` makes binjgb 9–19% slower but mGBA at most 4% slower, so
each core is built at the level that suits it. Neither module has imports or
JS glue; `WasmCore` is shared.

For scale, the rest of the app's first load is 75.5 KB brotli (mostly React).
The core is 22% of the bytes on the critical path with binjgb (97 KB total)
and 37% with mGBA (121 KB).

## Load time

**Core alone, cold.** Brotli-compressed, no HTTP or code cache, on the
main thread: `compileStreaming(fetch())`, instantiate, load a ROM, first
frame. Median of 7:

| Profile                                        | binjgb |   mGBA | Breakdown (binjgb / mGBA)                                        |
| ---------------------------------------------- | -----: | -----: | ---------------------------------------------------------------- |
| Mobile, slow 4G (1.6 Mbps, 150 ms RTT, 4× CPU) | 283 ms | 418 ms | download+compile 262 / 383, power-on 7 / 24, first frame 12 / 11 |
| Mobile, fast 4G (9 Mbps, 60 ms RTT, 4× CPU)    | 102 ms | 141 ms | 85 / 108, 7 / 23, 10 / 10                                        |
| Desktop, broadband (50 Mbps, 20 ms RTT)        |  31 ms |  40 ms | 27 / 32, 1.4 / 5.4, 2.2 / 2.7                                    |

Download dominates: V8 compiles wasm lazily and in parallel with the
download, so "compile" is effectively free. mGBA's slower power-on is its
sinc filter's 512 KB lookup table, computed with `sin()` at startup.

**The whole app, cold** (production build, no service worker, empty HTTP
cache; a returning player picks a game and presses Start immediately):

| Profile            | UI ready | Start → game running, binjgb | Start → game running, mGBA |
| ------------------ | -------: | ---------------------------: | -------------------------: |
| Mobile, slow 4G    |   970 ms |                       190 ms |                     296 ms |
| Mobile, fast 4G    |   380 ms |                        51 ms |                      56 ms |
| Desktop, broadband |   162 ms |                        36 ms |                      42 ms |

The worker starts downloading the selected core as soon as it starts
(`EmulatorHost.create({ preloadCore })`), in parallel with the UI. So unless
someone presses Start within a few hundred milliseconds on a slow
connection, the core is already ready. After the first visit, the service
worker serves everything from its cache.

## Takeaways

- **Keep binjgb as the default**, especially for embeds (e.g. AT Protocol
  web tiles), where 21.6 KB and the fastest cold start matter most.
- **Offer mGBA where accuracy matters**: Game Boy Color games, and MBC3 RTC
  games (e.g. Pokémon Gold/Silver/Crystal), whose clock only works properly
  on mGBA. A game could default to mGBA when its header says MBC3+TIMER.
- The PWA precaches both modules on install (66.7 KB brotli together, in the
  background), so switching cores works offline. A single-game embed should
  ship only its one core.
