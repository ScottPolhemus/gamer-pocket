import { describe, expect, it } from 'vitest'

import {
  accelerometerReading,
  attitudeFromUp,
  toScreenFrame,
  upFromOrientation,
  type Vec3,
} from '../../src/sensors/tilt.ts'

function expectVec(actual: Vec3, expected: Vec3): void {
  actual.forEach((value, i) => {
    expect(value).toBeCloseTo(expected[i] ?? Number.NaN, 6)
  })
}

describe('upFromOrientation', () => {
  it('points out of the screen when lying flat', () => {
    expectVec(upFromOrientation(0, 0), [0, 0, 1])
  })

  it('points to the top of the screen when held upright', () => {
    expectVec(upFromOrientation(90, 0), [0, 1, 0])
  })

  it('points left when the right side is lowered', () => {
    expectVec(upFromOrientation(0, 90), [-1, 0, 0])
  })
})

describe('toScreenFrame', () => {
  it('follows a landscape screen (rotated 90°: the device top points left)', () => {
    // The device's top is the screen's left; its right is the screen's top.
    expectVec(toScreenFrame([0, 1, 0], 90), [-1, 0, 0])
    expectVec(toScreenFrame([1, 0, 0], 90), [0, 1, 0])
  })
})

describe('accelerometerReading', () => {
  const at = (beta: number, gamma: number) => attitudeFromUp(upFromOrientation(beta, gamma))

  it('reads level in the neutral pose', () => {
    const { x, y } = accelerometerReading(at(40, 10), at(40, 10))
    expect(x).toBeCloseTo(0, 6)
    expect(y).toBeCloseTo(0, 6)
  })

  it('reads a full-strength tilt however the device is held', () => {
    // Held at 45° toward the player, then the right side lowered by 30°.
    const { x, y } = accelerometerReading(at(45, 30), at(45, 0))
    expect(x).toBeCloseTo(-0.5, 6)
    expect(y).toBeCloseTo(0, 6)
  })

  it('is negative when the top is raised', () => {
    const { x, y } = accelerometerReading(at(75, 0), at(45, 0))
    expect(x).toBeCloseTo(0, 6)
    expect(y).toBeCloseTo(-0.5, 6)
  })

  it('wraps rolls past upside down', () => {
    const { x } = accelerometerReading({ roll: -3, pitch: 0 }, { roll: 3, pitch: 0 })
    expect(x).toBeCloseTo(-Math.sin(2 * Math.PI - 6), 6)
  })
})
