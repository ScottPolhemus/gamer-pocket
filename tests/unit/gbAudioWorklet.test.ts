import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import type { AudioStreamMessage } from '../../src/emulator/audio/protocol.ts'

const SAMPLE_RATE = 48000
const QUANTUM = 128

interface Processor {
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean
}

// The worklet's global scope, enough to run the processor here.
let Processor: new () => Processor & { port: { onmessage: (event: unknown) => void } }

beforeAll(async () => {
  vi.stubGlobal('sampleRate', SAMPLE_RATE)
  vi.stubGlobal(
    'AudioWorkletProcessor',
    class {
      port = { onmessage: null }
    },
  )
  vi.stubGlobal('registerProcessor', (_: string, processor: typeof Processor) => {
    Processor = processor
  })
  await import('../../src/emulator/audio/gb-audio.worklet.ts')
})

afterEach(() => {
  vi.useRealTimers()
})

/**
 * Streams a game's audio (a ramp, so each frame is identifiable) from a
 * simulated emulator into the worklet, rendering in real time.
 */
function simulate({
  seconds,
  hz = 60,
  speed = 1,
  stall = () => false,
  missEvery = 0,
}: {
  seconds: number
  /** Display refreshes per second: the emulator sends audio once per refresh. */
  hz?: number
  /** The emulator's speed relative to the audio clock. */
  speed?: number
  /** Whether rendering is stalled (e.g. the context is starting) at time t. */
  stall?: (t: number) => boolean
  /** Every nth refresh is missed, its audio sent with the next one. */
  missEvery?: number
}) {
  vi.useFakeTimers()
  const processor = new Processor()
  let send: (message: AudioStreamMessage) => void = () => undefined
  processor.port.onmessage({
    data: {
      port: {
        set onmessage(handler: (event: { data: AudioStreamMessage }) => void) {
          send = (data) => {
            handler({ data })
          }
        },
      },
    },
  })

  const left = new Float32Array(QUANTUM)
  const right = new Float32Array(QUANTUM)
  let sent = 0 // Frames.
  let refreshes = 0
  /** Latency (ms) of the audio rendered at each time, from the ramp. */
  const latency: { t: number; ms: number }[] = []
  /** When audio was skipped (the ramp jumped ahead). */
  const skips: number[] = []
  let previous = 0
  const quanta = Math.round((seconds * SAMPLE_RATE) / QUANTUM)
  for (let q = 1; q <= quanta; q++) {
    const t = (q * QUANTUM) / SAMPLE_RATE
    vi.advanceTimersByTime((QUANTUM / SAMPLE_RATE) * 1000)
    while (refreshes < Math.floor(t * hz)) {
      refreshes++
      if (missEvery && refreshes % missEvery === 0) continue
      const due = Math.floor(t * speed * SAMPLE_RATE) - sent
      const samples = new Float32Array(due * 2)
      // The ramp: each frame's value is the time it was produced, in seconds.
      for (let i = 0; i < due; i++) samples[i * 2] = samples[i * 2 + 1] = (sent + i) / SAMPLE_RATE
      sent += due
      send(samples)
    }
    if (stall(t)) continue
    processor.process([], [[left, right]])
    for (const value of left) {
      // Consecutive frames are 1/SAMPLE_RATE apart, give or take the skew.
      if (value > 0 && previous > 0 && value - previous > 1.5 / SAMPLE_RATE) skips.push(t)
      if (value > 0) previous = value
    }
    const value = left[QUANTUM - 1] ?? 0
    if (value > 0) latency.push({ t, ms: (t * speed - value) * 1000 })
  }
  return { latency, skips, send, processor }
}

const after = (latency: { t: number; ms: number }[], t: number) =>
  latency.filter((sample) => sample.t >= t).map((sample) => sample.ms)

describe('gb-audio worklet', () => {
  it('plays with about 50 ms of latency, skipping nothing', () => {
    const { latency, skips } = simulate({ seconds: 5 })
    for (const ms of after(latency, 1)) expect(ms).toBeGreaterThan(35)
    for (const ms of after(latency, 1)) expect(ms).toBeLessThan(70)
    expect(skips).toEqual([])
  })

  it.each([0.1, 0.3, 1])(
    'drops audio produced while rendering was stalled for %d s (as when iOS starts audio)',
    (stalled) => {
      const { latency } = simulate({ seconds: stalled + 3, stall: (t) => t < stalled })
      // From the first audio heard.
      for (const ms of after(latency, stalled)) expect(ms).toBeLessThan(70)
    },
  )

  it.each([1.0046, 0.995])('holds latency when the emulator runs at %d× speed', (speed) => {
    const { latency, skips } = simulate({ seconds: 30, speed })
    for (const ms of after(latency, 10)) expect(ms).toBeGreaterThan(35)
    for (const ms of after(latency, 10)) expect(ms).toBeLessThan(70)
    expect(skips).toEqual([])
  })

  it.each([
    [60, 5],
    [30, 7],
  ])('keeps all audio when a %d Hz display misses refreshes', (hz, missEvery) => {
    const { skips } = simulate({ seconds: 5, hz, missEvery })
    expect(skips).toEqual([])
  })

  it('clears buffered audio', () => {
    const { send, processor } = simulate({ seconds: 1 })
    send('clear')
    const left = new Float32Array(QUANTUM)
    processor.process([], [[left, new Float32Array(QUANTUM)]])
    expect(left.every((value) => value === 0)).toBe(true)
  })
})
