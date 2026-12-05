/**
 * Emulation benchmark shared by the Node (bench/node.ts) and browser
 * (bench/browser.ts) runners: the same ROMs, input script and measurements,
 * driving each core through WasmCore exactly as the emulator worker does.
 */
import { WasmCore } from '../src/emulator/cores/WasmCore.ts'
import { BUTTON_BITS, type CoreId } from '../src/emulator/types.ts'
import { makeTestRom } from '../tests/fixtures/testRom.ts'

export const CORE_IDS: readonly CoreId[] = ['sameboy', 'binjgb', 'mgba']

/** Freely distributable ROMs from the cores' own repositories. */
export const ROMS = [
  {
    id: 'porklike',
    label: 'Porklike (GB Studio game, DMG)',
    path: 'native/binjgb/docs/porklike.gb',
  },
  {
    id: 'cpu_instrs',
    label: "blargg's cpu_instrs (CPU-bound, CGB)",
    path: 'native/binjgb/test/blargg/cpu_instrs.gb',
  },
  {
    id: 'dmg-acid2',
    label: 'dmg-acid2 (PPU test, DMG)',
    path: 'native/mgba/cinema/gb/acid/dmg-acid2/test.gb',
  },
  {
    id: 'cgb-acid2',
    label: 'cgb-acid2 (PPU test, CGB)',
    path: 'native/mgba/cinema/gb/acid/cgb-acid2/test.gbc',
  },
  { id: 'test-rom', label: 'Gamer Pocket test ROM (tight loop + audio)', path: null },
] as const

export type RomId = (typeof ROMS)[number]['id']

export const SAMPLE_RATE = 48000
export const FRAME_SECONDS = 70224 / 4194304
const FRAME_MS = FRAME_SECONDS * 1000

/** Deterministic input: cycles through buttons, each held for 20 frames. */
const SCRIPT = [
  BUTTON_BITS.start,
  0,
  BUTTON_BITS.a,
  BUTTON_BITS.right,
  BUTTON_BITS.down,
  BUTTON_BITS.left,
  BUTTON_BITS.up,
  BUTTON_BITS.b,
  0,
]

function buttonsAt(frame: number): number {
  return SCRIPT[Math.floor(frame / 20) % SCRIPT.length] ?? 0
}

export function testRom(): Uint8Array {
  return makeTestRom()
}

export interface StartupTimes {
  /** WebAssembly.compile of the module bytes. */
  compileMs: number
  /** Instantiation, ROM load and power-on. */
  instantiateMs: number
  /** The first emulated frame (cold code, plus any one-off setup). */
  firstFrameMs: number
}

export interface RunStats {
  frames: number
  /** Mean wall time per emulated frame, including audio and video readback. */
  meanMs: number
  medianMs: number
  p99Ms: number
  maxMs: number
  /** How many times faster than real time (59.73 fps). */
  speed: number
  /** Share of a 60 Hz display frame's budget used, on average. */
  budgetPercent: number
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
}

/** |totalMs| is timed around the whole run: browsers coarsen performance.now(). */
export function summarize(times: number[], totalMs: number): RunStats {
  const sorted = [...times].sort((a, b) => a - b)
  const meanMs = totalMs / times.length
  return {
    frames: times.length,
    meanMs,
    medianMs: percentile(sorted, 0.5),
    p99Ms: percentile(sorted, 0.99),
    maxMs: sorted.at(-1) ?? 0,
    speed: FRAME_MS / meanMs,
    budgetPercent: (meanMs / (1000 / 60)) * 100,
  }
}

export async function startCore(
  id: CoreId,
  bytes: BufferSource,
  rom: Uint8Array,
): Promise<{ core: WasmCore; startup: StartupTimes }> {
  let t = performance.now()
  const module = await WebAssembly.compile(bytes)
  const compileMs = performance.now() - t

  t = performance.now()
  const core = await WasmCore.create(id, module, { sampleRate: SAMPLE_RATE })
  core.loadRom(rom)
  const instantiateMs = performance.now() - t

  t = performance.now()
  stepFrame(core, 0)
  const firstFrameMs = performance.now() - t

  return { core, startup: { compileMs, instantiateMs, firstFrameMs } }
}

/** One frame of the worker's loop: input, emulation, audio and video out. */
function stepFrame(core: WasmCore, frame: number): void {
  core.setButtons(buttonsAt(frame))
  core.advance(FRAME_SECONDS)
  core.takeAudio()
  core.frameBuffer().slice()
}

/**
 * Runs |warmupFrames| (so the wasm is optimized by the top-tier compiler),
 * then times |frames| frames individually.
 */
export function measure(core: WasmCore, warmupFrames: number, frames: number): RunStats {
  let frame = 1
  for (const end = frame + warmupFrames; frame < end; frame++) stepFrame(core, frame)
  const times: number[] = []
  const start = performance.now()
  for (const end = frame + frames; frame < end; frame++) {
    const t = performance.now()
    stepFrame(core, frame)
    times.push(performance.now() - t)
  }
  return summarize(times, performance.now() - start)
}
