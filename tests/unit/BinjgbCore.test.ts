import { readFile } from 'node:fs/promises'
import { beforeEach, describe, expect, it } from 'vitest'

import { BinjgbCore } from '../../src/emulator/binjgb/BinjgbCore.ts'
import { BUTTON_BITS, SCREEN_HEIGHT, SCREEN_WIDTH } from '../../src/emulator/types.ts'
import { makeTestRom } from '../fixtures/testRom.ts'

const wasm = await readFile(new URL('../../src/emulator/binjgb/binjgb.wasm', import.meta.url))
const module = await WebAssembly.compile(wasm)
const SAMPLE_RATE = 48000
const FRAME_SECONDS = 70224 / 4194304

const LIGHT_GRAY = [170, 170, 170, 255]
const DARK_GRAY = [85, 85, 85, 255]
const WHITE = [255, 255, 255, 255]

function firstPixel(core: BinjgbCore): number[] {
  return Array.from(core.frameBuffer().subarray(0, 4))
}

describe('BinjgbCore', () => {
  let core: BinjgbCore

  beforeEach(async () => {
    core = await BinjgbCore.create(module, { sampleRate: SAMPLE_RATE })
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

  it('applies joypad input', () => {
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(WHITE)

    core.setButtons(BUTTON_BITS.a)
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(LIGHT_GRAY)

    // The test ROM latches the last pressed buttons.
    core.setButtons(0)
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(LIGHT_GRAY)

    core.setButtons(BUTTON_BITS.b)
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(DARK_GRAY)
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
    core.advance(FRAME_SECONDS * 3)
    expect(firstPixel(core)).toEqual(DARK_GRAY)
  })

  it('tolerates save files of the wrong size', () => {
    core.writeSaveRam(new Uint8Array(8192 + 48).fill(7))
    expect(core.readSaveRam()[8191]).toBe(7)
    core.writeSaveRam(new Uint8Array([1, 2]))
    expect(Array.from(core.readSaveRam().subarray(0, 3))).toEqual([1, 2, 0])
  })

  it('saves and restores state', () => {
    core.setButtons(BUTTON_BITS.a)
    core.advance(FRAME_SECONDS * 3)
    core.setButtons(0)
    const state = core.saveState()
    const counter = core.readSaveRam()[1]

    core.setButtons(BUTTON_BITS.b)
    core.advance(0.5)
    expect(firstPixel(core)).toEqual(DARK_GRAY)

    core.loadState(state)
    expect(core.readSaveRam()[1]).toBe(counter)
    core.setButtons(0)
    core.advance(FRAME_SECONDS * 2)
    expect(firstPixel(core)).toEqual(LIGHT_GRAY)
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
