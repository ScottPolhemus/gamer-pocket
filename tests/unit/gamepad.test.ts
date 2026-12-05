import { describe, expect, it } from 'vitest'

import { readGamepads, type GamepadState } from '../../src/input/gamepad.ts'

function pad(pressed: number[] = [], axes: number[] = [0, 0, 0, 0]): GamepadState {
  const buttons = Array.from({ length: 17 }, (_, i) => ({
    pressed: pressed.includes(i),
    touched: pressed.includes(i),
    value: pressed.includes(i) ? 1 : 0,
  }))
  return { buttons, axes }
}

describe('readGamepads', () => {
  it('maps the standard layout by position: right is A, bottom is B', () => {
    expect([...readGamepads([pad([1])]).buttons]).toEqual(['a'])
    expect([...readGamepads([pad([0])]).buttons]).toEqual(['b'])
    expect([...readGamepads([pad([3, 2])]).buttons].sort()).toEqual(['a', 'b'])
    expect([...readGamepads([pad([8, 9, 12, 15])]).buttons].sort()).toEqual([
      'right',
      'select',
      'start',
      'up',
    ])
  })

  it('treats the left stick as the D-pad', () => {
    expect([...readGamepads([pad([], [-0.9, 0.7])]).buttons].sort()).toEqual(['down', 'left'])
    expect(readGamepads([pad([], [0.4, -0.4])]).buttons.size).toBe(0)
  })

  it('reads the right stick, ignoring the deadzone', () => {
    expect(readGamepads([pad([], [0, 0, 0.5, -1])]).stick).toEqual({ x: 0.5, y: -1 })
    expect(readGamepads([pad([], [0, 0, 0.1, 0.05])]).stick).toEqual({ x: 0, y: 0 })
  })

  it('combines several gamepads', () => {
    const reading = readGamepads([null, pad([1], [0, 0, 0.2, 0]), pad([0], [0, 0, -0.8, 0])])
    expect([...reading.buttons].sort()).toEqual(['a', 'b'])
    expect(reading.stick).toEqual({ x: -0.8, y: 0 })
  })
})
