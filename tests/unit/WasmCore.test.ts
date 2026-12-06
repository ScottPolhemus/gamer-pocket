import { readFile } from 'node:fs/promises'
import { beforeEach, describe, expect, it } from 'vitest'

import { WasmCore } from '../../src/emulator/cores/WasmCore.ts'
import {
  BUTTON_BITS,
  CAMERA_HEIGHT,
  CAMERA_WIDTH,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  type CoreId,
} from '../../src/emulator/types.ts'
import {
  CARTRIDGE_MBC3_TIMER_RAM_BATTERY,
  makeCameraTestRom,
  makePrinterTestRom,
  makeRumbleTestRom,
  makeTestRom,
  PRINTER_TEST_MARGINS,
  makeTiltTestRom,
} from '../fixtures/testRom.ts'

async function compile(id: CoreId): Promise<WebAssembly.Module> {
  const url = new URL(`../../src/emulator/cores/${id}.wasm`, import.meta.url)
  return WebAssembly.compile(await readFile(url))
}

const CORES = [
  { id: 'sameboy' as const, module: await compile('sameboy') },
  { id: 'binjgb' as const, module: await compile('binjgb') },
  { id: 'mgba' as const, module: await compile('mgba') },
]
const SAMPLE_RATE = 48000
const FRAME_SECONDS = 70224 / 4194304
/** binjgb completes its first frame a few frames after power-on. */
const STARTUP_SECONDS = FRAME_SECONDS * 6

/** The first pixel, rounded so palettes that differ slightly compare equal. */
function firstPixel(core: WasmCore): number[] {
  return Array.from(core.frameBuffer().subarray(0, 4), (x) => Math.round(x / 16) * 16)
}

function shade(value: number): number[] {
  const rounded = Math.round(value / 16) * 16
  return [rounded, rounded, rounded, 256]
}

describe.each(CORES)('WasmCore ($id)', ({ id, module }) => {
  let core: WasmCore

  beforeEach(async () => {
    core = await WasmCore.create(id, module, { sampleRate: SAMPLE_RATE })
    core.loadRom(makeTestRom())
  })

  it('runs in real time and produces video frames and audio', () => {
    // Like hardware, the first frames after the LCD turns on are not shown.
    core.advance(1)
    core.takeAudio()

    const frames = core.advance(1)
    expect(frames).toBeGreaterThanOrEqual(59)
    expect(frames).toBeLessThanOrEqual(60)
    expect(core.frameBuffer()).toHaveLength(SCREEN_WIDTH * SCREEN_HEIGHT * 4)

    const audio = core.takeAudio()
    expect(audio.length / 2).toBeCloseTo(SAMPLE_RATE, -2)
    // The test ROM plays a square wave, centred on zero (no DC offset).
    const left = audio.filter((_, i) => i % 2 === 0)
    const peakToPeak = Math.max(...left) - Math.min(...left)
    const mean = left.reduce((sum, x) => sum + x, 0) / left.length
    expect(peakToPeak).toBeGreaterThan(0.3)
    expect(peakToPeak).toBeLessThanOrEqual(2)
    expect(Math.abs(mean)).toBeLessThan(0.02)
    expect(core.takeAudio()).toHaveLength(0)
  })

  it('keeps exact time however finely it is advanced', () => {
    core.advance(STARTUP_SECONDS)
    // Each step ends mid-instruction; the overshoot is made up next time.
    let frames = 0
    for (let i = 0; i < 120 * 50; i++) frames += core.advance(FRAME_SECONDS / 50)
    expect(frames).toBeGreaterThanOrEqual(119)
    expect(frames).toBeLessThanOrEqual(120)
    // Whole frames at a time complete exactly one frame each.
    for (let i = 0; i < 120; i++) expect(core.advance(FRAME_SECONDS)).toBe(1)
  })

  it('applies joypad input', () => {
    core.advance(STARTUP_SECONDS)
    expect(firstPixel(core)).toEqual(shade(255))

    core.setButtons(BUTTON_BITS.a)
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(shade(170))

    // The test ROM latches the last pressed buttons.
    core.setButtons(0)
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(shade(170))

    core.setButtons(BUTTON_BITS.b)
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(shade(85))
  })

  it('shows only completed frames, never one being drawn', () => {
    core.advance(STARTUP_SECONDS)
    // The screen turns from white to light gray as the frame is drawn.
    core.setButtons(BUTTON_BITS.a)
    let shown = core.frameBuffer().slice()
    let changes = 0
    for (let i = 0; i < 24; i++) {
      const frames = core.advance(FRAME_SECONDS / 4)
      const current = core.frameBuffer().slice()
      const same = current.every((value, index) => value === shown[index])
      if (frames === 0) expect(same).toBe(true)
      if (!same) changes++
      shown = current
    }
    expect(changes).toBeGreaterThan(0)
    expect(firstPixel(core)).toEqual(shade(170))
  })

  it('reports and round-trips battery RAM', () => {
    expect(core.saveRamSize).toBe(8192)
    core.setButtons(BUTTON_BITS.b)
    core.advance(FRAME_SECONDS)
    expect(core.consumeSaveRamDirty()).toBe(true)
    expect(core.consumeSaveRamDirty()).toBe(false)

    const sram = core.readSaveRam()
    expect(sram[0]).toBe(0b10) // B

    core.reset()
    core.writeSaveRam(sram)
    expect(core.readSaveRam()[0]).toBe(0b10)
    core.advance(STARTUP_SECONDS)
    expect(firstPixel(core)).toEqual(shade(85))
  })

  it('tolerates save files of the wrong size', () => {
    core.writeSaveRam(new Uint8Array(8192 + 48).fill(7))
    expect(core.readSaveRam()[8191]).toBe(7)
    core.writeSaveRam(new Uint8Array([1, 2]))
    const sram = core.readSaveRam()
    expect(sram).toHaveLength(8192)
    expect(Array.from(sram.subarray(0, 2))).toEqual([1, 2])
  })

  it('saves and restores state', () => {
    core.setButtons(BUTTON_BITS.a)
    core.advance(FRAME_SECONDS * 3)
    core.setButtons(0)
    const state = core.saveState()
    const counter = core.readSaveRam()[1]

    core.setButtons(BUTTON_BITS.b)
    core.advance(0.5)
    expect(firstPixel(core)).toEqual(shade(85))

    core.loadState(state)
    expect(core.readSaveRam()[1]).toBe(counter)
    core.setButtons(0)
    core.advance(FRAME_SECONDS * 2)
    expect(firstPixel(core)).toEqual(shade(170))
  })

  it('shows original Game Boy games in the palette set', () => {
    // Shades 0 (lightest) to 3; channels in steps of 16, as mGBA keeps 5 bits.
    const sepia = [0xf0d0a0, 0xc09060, 0x806040, 0x302010]
    const teal = [0xa0f0e0, 0x60c0b0, 0x408070, 0x103020]
    const color = (rgb: number) => [rgb >> 16, (rgb >> 8) & 0xff, rgb & 0xff, 256]

    // Takes effect while a game runs...
    core.advance(STARTUP_SECONDS)
    core.setPalette([...sepia, ...teal, ...teal])
    core.advance(FRAME_SECONDS * 2)
    expect(firstPixel(core)).toEqual(color(0xf0d0a0))
    core.setButtons(BUTTON_BITS.a) // BGP = 1: shade 1
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(color(0xc09060))

    // ...over the colours a save state was made with...
    const state = core.saveState()
    core.setPalette([...teal, ...sepia, ...sepia])
    core.loadState(state)
    core.advance(FRAME_SECONDS * 2)
    expect(firstPixel(core)).toEqual(color(0x60c0b0))

    // ...and for games loaded later.
    core.loadRom(makeTestRom())
    core.advance(STARTUP_SECONDS)
    expect(firstPixel(core)).toEqual(color(0xa0f0e0))

    expect(() => {
      core.setPalette(sepia)
    }).toThrow()
  })

  it('rejects invalid state', () => {
    expect(() => {
      core.loadState(new Uint8Array(10))
    }).toThrow(/incompatible/i)
  })

  it('rejects non-ROM data', () => {
    expect(() => {
      core.loadRom(new Uint8Array(16))
    }).toThrow(/not a game boy rom/i)
  })
})

describe('real-time clock', () => {
  const RAM_SIZE = 8192
  const FOOTER_SIZE = 48
  const WALL_CLOCK_CORES = CORES.filter(({ id }) => id === 'sameboy' || id === 'mgba')

  /** The RTC registers (seconds, minutes, hours, days) in a save's footer. */
  function clock(sram: Uint8Array): number[] {
    const view = new DataView(sram.buffer, sram.byteOffset + RAM_SIZE, FOOTER_SIZE)
    return [0, 4, 8, 12].map((offset) => view.getUint32(offset, true))
  }

  async function createAt(id: CoreId, module: WebAssembly.Module, now: () => number) {
    const core = await WasmCore.create(id, module, { sampleRate: SAMPLE_RATE, now })
    core.loadRom(makeTestRom(CARTRIDGE_MBC3_TIMER_RAM_BATTERY))
    core.advance(0.1)
    return core
  }

  it.each(WALL_CLOCK_CORES)(
    'follows wall-clock time and persists in battery saves ($id)',
    async ({ id, module }) => {
      let now = Date.UTC(2026, 0, 1)
      const core = await createAt(id, module, () => now)

      // Battery saves carry the common (VBA-M style) 48-byte RTC footer.
      expect(core.saveRamSize).toBe(RAM_SIZE + FOOTER_SIZE)
      const start = clock(core.readSaveRam())

      // A day, an hour, a minute and a second pass while the game is closed.
      const saved = core.readSaveRam()
      now += ((24 + 1) * 3600 + 61) * 1000
      core.loadRom(makeTestRom(CARTRIDGE_MBC3_TIMER_RAM_BATTERY))
      core.writeSaveRam(saved)
      core.advance(0.1)

      const end = clock(core.readSaveRam())
      expect(end).toEqual([
        ((start[0] ?? 0) + 1) % 60,
        ((start[1] ?? 0) + 1) % 60,
        ((start[2] ?? 0) + 1) % 24,
        (start[3] ?? 0) + 1,
      ])
    },
  )

  const PAIRS = WALL_CLOCK_CORES.flatMap((from) =>
    WALL_CLOCK_CORES.filter((to) => to !== from).map((to) => ({ from, to })),
  )

  it.each(PAIRS)(
    'keeps the clock when a save moves from $from.id to $to.id',
    async ({ from, to }) => {
      let now = Date.UTC(2026, 0, 1)
      const source = await createAt(from.id, from.module, () => now)
      now += (3 * 3600 + 120) * 1000 // The clock runs on the first core...
      source.advance(0.1)
      const saved = source.readSaveRam()

      now += 3600 * 1000 // ...and while the game is closed.
      const target = await createAt(to.id, to.module, () => now)
      target.writeSaveRam(saved)
      target.advance(0.1)
      const [seconds, minutes, hours, days] = clock(saved)
      expect(clock(target.readSaveRam())).toEqual([seconds, minutes, (hours ?? 0) + 1, days])
    },
  )
})

describe.each(CORES)('rumble ($id)', ({ id, module }) => {
  const rumbles = id !== 'binjgb'

  it(rumbles ? 'reports the rumble motor' : 'has no rumble', async () => {
    const core = await WasmCore.create(id, module, { sampleRate: SAMPLE_RATE })
    expect(core.rumble()).toBe(0) // No game
    core.loadRom(makeRumbleTestRom())
    core.advance(FRAME_SECONDS * 3)
    expect(core.rumble()).toBe(0)

    core.setButtons(BUTTON_BITS.a)
    core.advance(FRAME_SECONDS * 3)
    expect(core.rumble()).toBeCloseTo(rumbles ? 1 : 0, 1)

    core.setButtons(0)
    core.advance(FRAME_SECONDS * 3)
    expect(core.rumble()).toBe(0)
  })

  it('stops rumbling once the ROM is unloaded', async () => {
    const core = await WasmCore.create(id, module, { sampleRate: SAMPLE_RATE })
    core.loadRom(makeRumbleTestRom())
    core.setButtons(BUTTON_BITS.a)
    core.advance(FRAME_SECONDS * 3)
    core.unload()
    expect(core.rumble()).toBe(0)
  })
})

describe('accessories (sameboy)', () => {
  const sameboy = CORES.find(({ id }) => id === 'sameboy')
  if (!sameboy) throw new Error('SameBoy core missing')

  it('feeds the accelerometer to MBC7 cartridges', async () => {
    const core = await WasmCore.create('sameboy', sameboy.module, { sampleRate: SAMPLE_RATE })
    core.loadRom(makeTiltTestRom())
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(shade(170)) // Level

    core.setAccelerometer(1, 0)
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(shade(255))

    core.setAccelerometer(-1, 0)
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(shade(85))
  })

  it('shows camera images to Game Boy Camera cartridges', async () => {
    const core = await WasmCore.create('sameboy', sameboy.module, { sampleRate: SAMPLE_RATE })
    core.loadRom(makeCameraTestRom())
    const image = (value: number) => new Uint8Array(CAMERA_WIDTH * CAMERA_HEIGHT).fill(value)

    for (const [value, expected] of [
      [224, 255],
      [160, 170],
      [96, 85],
      [32, 0],
    ] as const) {
      core.setCameraImage(image(value))
      core.advance(FRAME_SECONDS * 3)
      expect(firstPixel(core)).toEqual(shade(expected))
    }
    expect(() => {
      core.setCameraImage(new Uint8Array(10))
    }).toThrow(/128x112/)
  })

  it('prints on the Game Boy Printer', async () => {
    const core = await WasmCore.create('sameboy', sameboy.module, { sampleRate: SAMPLE_RATE })
    core.loadRom(makePrinterTestRom())
    core.advance(2) // The transfer takes about 0.7 s.

    const prints = core.takePrints()
    expect(prints).toHaveLength(1)
    const [strip] = prints
    expect(strip).toMatchObject({
      height: 16,
      topMargin: PRINTER_TEST_MARGINS.top,
      bottomMargin: PRINTER_TEST_MARGINS.bottom,
    })
    expect(strip?.pixels).toHaveLength(SCREEN_WIDTH * 16 * 4)
    expect(Array.from(new Set(strip?.pixels))).toEqual([0, 255]) // Black, opaque
    expect(core.takePrints()).toHaveLength(0)
  })
})

describe('frame blending', () => {
  const found = CORES.find(({ id }) => id === 'sameboy')
  if (!found) throw new Error('SameBoy core missing')
  const sameboy = found.module

  /** The red value of column 80 in each row. */
  function rows(core: WasmCore): number[] {
    const frame = core.frameBuffer()
    return Array.from({ length: SCREEN_HEIGHT }, (_, y) => frame[(y * SCREEN_WIDTH + 80) * 4] ?? 0)
  }

  /** Each frame's rows (see rows()) going from white to light gray (pressing A). */
  async function fadeToLightGray(blending: boolean): Promise<number[][]> {
    const core = await WasmCore.create('sameboy', sameboy, { sampleRate: SAMPLE_RATE })
    core.setFrameBlending(blending)
    core.loadRom(makeTestRom())
    core.advance(STARTUP_SECONDS)
    core.setButtons(BUTTON_BITS.a)
    const frames: number[][] = []
    for (let i = 0; i < 5; i++) {
      expect(core.advance(FRAME_SECONDS)).toBe(1)
      frames.push(rows(core))
    }
    return frames
  }

  it('is supported by SameBoy only', async () => {
    for (const { id, module } of CORES) {
      const core = await WasmCore.create(id, module, { sampleRate: SAMPLE_RATE })
      expect(core.supportsFrameBlending).toBe(id === 'sameboy')
    }
  })

  it('mixes in the previous frame, a third or two thirds on alternate rows', async () => {
    const white = 255
    const [lightGray] = (await fadeToLightGray(false)).at(-1) ?? []
    if (lightGray === undefined) throw new Error('No frame')
    const values = (frame: number[] | undefined) => [...new Set(frame)].sort((a, b) => a - b)

    // In linear light (gamma 2.2), as SameBoy's shader does it.
    const mix = (previousShare: number) => {
      const linear = (value: number) => (value / 255) ** 2.2
      const mixed = linear(lightGray) * (1 - previousShare) + linear(white) * previousShare
      return Math.round(mixed ** (1 / 2.2) * 255)
    }
    const frames = await fadeToLightGray(true)
    // The first frame wholly after the change (the one before is split).
    const blended = frames.find((frame) => values(frame).length === 2)
    expect(values(blended)).toEqual([mix(1 / 3), mix(2 / 3)])
    // Alternate rows take a third and two thirds.
    const [even, odd] = blended ?? []
    if (even === undefined || odd === undefined) throw new Error('No frame')
    expect(blended?.every((value, y) => value === (y % 2 ? odd : even))).toBe(true)
    expect(even).not.toBe(odd)
    // Then it settles.
    expect(values(frames.at(-1))).toEqual([lightGray])
  })

  it('shows frames as they are when off', async () => {
    const frames = await fadeToLightGray(false)
    for (const frame of frames.slice(-3)) expect(new Set(frame).size).toBe(1)
  })
})
