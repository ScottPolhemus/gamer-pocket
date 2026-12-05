# Core benchmarks: SameBoy, binjgb and mGBA

All three cores are built by `native/build.sh` with the same toolchain (clang 18,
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

|                                           | SameBoy (default)      | binjgb                                       | mGBA                   |
| ----------------------------------------- | ---------------------- | -------------------------------------------- | ---------------------- |
| Module, brotli / gzip / raw               | 48.9 / 55.9 / 157.8 KB | **21.6** / 26.4 / 92.5 KB                    | 45.4 / 54.4 / 148.7 KB |
| Time per frame (Chromium worker, 5 ROMs)  | 0.77–1.36 ms           | **0.28–0.46 ms**                             | 0.55–0.98 ms           |
| Speed vs. real time                       | 12–22×                 | **37–59×**                                   | 17–30×                 |
| Cold core load, slow 4G + 4× CPU slowdown | 462 ms                 | **282 ms**                                   | 431 ms                 |
| Cold core load, broadband                 | 49 ms                  | **31 ms**                                    | 42 ms                  |
| Accuracy                                  | **Best** (DMG and CGB) | DMG cycle-accurate; CGB "hacky-but-passable" | Strong DMG and CGB     |
| MBC3 real-time clock                      | Wall clock, in `.sav`  | Emulated time only                           | Wall clock, in `.sav`  |

All three run far faster than real time, so any of them is viable
everywhere. SameBoy is the most accurate by a wide margin (see
[Accuracy](#accuracy)) and costs about 3–4× binjgb per frame, which still
leaves plenty of headroom on a slow phone (see below). binjgb is the smallest and
fastest. mGBA sits between them, and is the one with a path to Game Boy
Advance support.

## Accuracy

From the [Game Boy emulator shootout](https://gbdev.io/GBEmulatorShootout/)
(test ROMs passed, June 2026): SameBoy 253/264, mGBA 150/264, binjgb 144/207
(not run on every suite). Our own run of the Game Boy Color-mode tests
(Mooneye, SameSuite, blargg, cgb-acid2) on the builds shipped here: SameBoy
95/102, mGBA 36, binjgb 31. SameBoy's failures are tests for other hardware
revisions or ones that depend on the real boot ROM (see Known limitations in
the main README).

## Emulation speed

Mean wall time per emulated frame (1,800 frames after a 300-frame warm-up,
median of 3–5 runs; the frame budget at 60 Hz is 16.7 ms):

Chromium (worker):

| ROM                                   |        SameBoy |         binjgb |           mGBA |
| ------------------------------------- | -------------: | -------------: | -------------: |
| Porklike (GB Studio game, DMG)        | 1.225 ms (14×) | 0.322 ms (52×) | 0.612 ms (27×) |
| blargg cpu_instrs (CPU-bound, CGB)    | 1.360 ms (12×) | 0.458 ms (37×) | 0.983 ms (17×) |
| dmg-acid2 (PPU test, DMG)             | 1.078 ms (16×) | 0.282 ms (59×) | 0.559 ms (30×) |
| cgb-acid2 (PPU test, CGB)             | 0.774 ms (22×) | 0.288 ms (58×) | 0.550 ms (30×) |
| Test ROM (tight loop, constant audio) | 1.220 ms (14×) | 0.314 ms (53×) | 0.736 ms (23×) |

Node:

| ROM        |  SameBoy |   binjgb |     mGBA |
| ---------- | -------: | -------: | -------: |
| Porklike   | 1.311 ms | 0.274 ms | 0.623 ms |
| cpu_instrs | 1.536 ms | 0.457 ms | 0.923 ms |
| dmg-acid2  | 1.181 ms | 0.251 ms | 0.553 ms |
| cgb-acid2  | 0.867 ms | 0.248 ms | 0.547 ms |
| Test ROM   | 1.401 ms | 0.280 ms | 0.761 ms |

On a phone with a 4× slower CPU (Lighthouse's mobile assumption; an
estimate, not measured), the worst case would be about 5.4 ms (SameBoy),
1.8 ms (binjgb) and 3.9 ms (mGBA) per frame: 33%, 11% and 24% of the frame
budget.

SameBoy's cost is accuracy: it emulates the PPU's pixel FIFO and the CPU's
memory accesses at sub-instruction timing.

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

| Module                     |       Raw |  gzip -9 | brotli -q 11 |
| -------------------------- | --------: | -------: | -----------: |
| SameBoy, -O3               | 199,251 B | 64,588 B |     54,607 B |
| **SameBoy, -Os (shipped)** | 157,756 B | 55,866 B | **48,933 B** |
| **binjgb, -O3 (shipped)**  |  92,522 B | 26,358 B | **21,649 B** |
| binjgb, -Os                |  73,775 B | 21,139 B |     17,781 B |
| mGBA, -O3                  | 228,776 B | 73,991 B |     57,400 B |
| **mGBA, -Os (shipped)**    | 148,728 B | 54,422 B | **45,356 B** |

`-Os` makes binjgb 9–19% slower but SameBoy and mGBA at most 4% slower, so
each core is built at the level that suits it. No module has imports or JS
glue; `WasmCore` is shared.

For scale, the rest of the app's first load is 75.5 KB brotli (mostly React).
The core is 39% of the bytes on the critical path with SameBoy (124 KB
total), 22% with binjgb (97 KB) and 38% with mGBA (121 KB).

## Load time

**Core alone, cold.** Brotli-compressed, no HTTP or code cache, on the
main thread: `compileStreaming(fetch())`, instantiate, load a ROM, first
frame. Median of 7:

| Profile                                        | SameBoy | binjgb |   mGBA |
| ---------------------------------------------- | ------: | -----: | -----: |
| Mobile, slow 4G (1.6 Mbps, 150 ms RTT, 4× CPU) |  462 ms | 282 ms | 431 ms |
| Mobile, fast 4G (9 Mbps, 60 ms RTT, 4× CPU)    |  190 ms | 110 ms | 148 ms |
| Desktop, broadband (50 Mbps, 20 ms RTT)        |   49 ms |  31 ms |  42 ms |

Breakdown (SameBoy / binjgb / mGBA, ms):

| Profile   | Download + compile | Power-on       | First frame     |
| --------- | ------------------ | -------------- | --------------- |
| Slow 4G   | 398 / 263 / 391    | 44 / 7.1 / 26  | 22 / 11 / 14    |
| Fast 4G   | 114 / 88 / 109     | 47 / 8.0 / 27  | 24 / 12 / 12    |
| Broadband | 32 / 27 / 33       | 10 / 1.4 / 5.8 | 5.4 / 2.3 / 3.2 |

Download dominates: V8 compiles wasm lazily and in parallel with the
download, so "compile" is effectively free. mGBA's slower power-on is its
sinc filter's 512 KB lookup table, computed with `sin()` at startup.
SameBoy is slower still to power on, though it stays under 50 ms even on the
throttled CPU.

**The whole app, cold** (production build, no service worker, empty HTTP
cache; a returning player picks a game and presses Start immediately):

| Profile            | UI ready | Start → running, SameBoy | Start → running, binjgb | Start → running, mGBA |
| ------------------ | -------: | -----------------------: | ----------------------: | --------------------: |
| Mobile, slow 4G    |  ~995 ms |                   327 ms |                  166 ms |                304 ms |
| Mobile, fast 4G    |  ~420 ms |                    84 ms |                   72 ms |                 56 ms |
| Desktop, broadband |  ~165 ms |                    49 ms |                   39 ms |                 41 ms |

The worker starts downloading the selected core as soon as it starts
(`EmulatorHost.create({ preloadCore })`), in parallel with the UI. So unless
someone presses Start within a few hundred milliseconds on a slow
connection, the core is already ready. After the first visit, the service
worker serves everything from its cache.

## Takeaways

- **SameBoy is the default**: the most accurate core, especially for Game
  Boy Color games, with a wall-clock RTC, at a cost that is still small next
  to the frame budget and adds about 0.2 s to a cold start on slow 4G.
- **binjgb stays for embeds** (e.g. AT Protocol web tiles), where 21.6 KB
  and the fastest cold start matter most, and for slow devices.
- **mGBA stays** as the route to Game Boy Advance support, and as a middle
  ground.
- The PWA precaches all three modules on install (116 KB brotli together, in
  the background), so switching cores works offline. A single-game embed
  should ship only its one core.
