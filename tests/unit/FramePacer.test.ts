import { describe, expect, it } from 'vitest'

import { FRAME_SECONDS, FramePacer } from '../../src/emulator/worker/FramePacer.ts'

/**
 * Feeds `seconds` of refreshes at `hz` after `start`. Returns the emulated time
 * per refresh, and the last refresh's time.
 */
function run(pacer: FramePacer, hz: number, seconds: number, start = 0, jitterMs = 0) {
  const steps: number[] = []
  const count = Math.round(seconds * hz)
  for (let i = 0; i < count; i++) {
    // Deterministic jitter, so failures reproduce.
    const jitter = jitterMs * Math.sin(i * 12.9898)
    steps.push(pacer.next(start + ((i + 1) * 1000) / hz + jitter))
  }
  return { steps, end: start + (count * 1000) / hz }
}

describe('FramePacer', () => {
  it.each([
    [60, 1],
    [59.94, 1],
    [120, 1 / 2],
    [30, 2],
  ])('locks to a %d Hz display, %d Game Boy frames per refresh', (hz, frames) => {
    const pacer = new FramePacer()
    const { steps } = run(pacer, hz, 2, 0, 1)
    expect(pacer.lockedStep).toBe(frames * FRAME_SECONDS)
    expect(steps.slice(-30).every((step) => step === frames * FRAME_SECONDS)).toBe(true)
  })

  it.each([90, 144, 75])('runs a %d Hz display in real time', (hz) => {
    const pacer = new FramePacer()
    const { steps } = run(pacer, hz, 2)
    expect(pacer.lockedStep).toBeNull()
    for (const step of steps.slice(1)) expect(step).toBeCloseTo(1 / hz, 6)
  })

  it('makes up refreshes the page missed', () => {
    const pacer = new FramePacer()
    const { end } = run(pacer, 60, 1)
    expect(pacer.next(end + 3 * (1000 / 60))).toBe(3 * FRAME_SECONDS)
    expect(pacer.lockedStep).toBe(FRAME_SECONDS)
  })

  it('follows the display when its rate changes', () => {
    const pacer = new FramePacer()
    let { end } = run(pacer, 60, 1)
    // Low power mode: 30 Hz is two 60 Hz refreshes, so two frames each.
    ;({ end } = run(pacer, 30, 1, end))
    expect(pacer.next(end + 1000 / 30)).toBe(2 * FRAME_SECONDS)
    // And back.
    ;({ end } = run(pacer, 60, 1, end))
    expect(pacer.next(end + 1000 / 60)).toBe(FRAME_SECONDS)
    // A rate it can't lock to.
    run(pacer, 90, 5, end)
    expect(pacer.lockedStep).toBeNull()
  })

  it('emulates nothing across a pause, and at most 0.1 s after a stall', () => {
    const pacer = new FramePacer()
    const { end } = run(pacer, 60, 1)
    pacer.restart()
    expect(pacer.next(end + 5000)).toBe(0)
    expect(pacer.next(end + 6000)).toBe(0.1)
  })
})
