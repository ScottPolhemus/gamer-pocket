import { describe, expect, it, vi } from 'vitest'

import {
  canVibrateDevice,
  hasGamepad,
  subscribeGamepads,
  type RumbleSupportTarget,
} from '../../src/input/rumbleSupport.ts'

function fakeWindow({
  vibrate = true,
  touch = true,
  pads = [] as ({ connected: boolean } | null)[],
  getGamepads = true,
} = {}): RumbleSupportTarget {
  return {
    navigator: {
      vibrate: vibrate ? () => true : undefined,
      getGamepads: getGamepads ? () => pads : undefined,
    },
    matchMedia: (query) => ({ matches: touch && query === '(pointer: coarse)' }),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
}

describe('canVibrateDevice', () => {
  it('is true for a touch device with the Vibration API', () => {
    expect(canVibrateDevice(fakeWindow())).toBe(true)
  })

  it('is false without the Vibration API (iOS)', () => {
    expect(canVibrateDevice(fakeWindow({ vibrate: false }))).toBe(false)
  })

  it('is false on a desktop, which has the API but no motor', () => {
    expect(canVibrateDevice(fakeWindow({ touch: false }))).toBe(false)
  })
})

describe('hasGamepad', () => {
  it('is true while a gamepad is connected', () => {
    expect(hasGamepad(fakeWindow({ pads: [null, { connected: true }] }))).toBe(true)
  })

  it('is false with no gamepads, disconnected ones, or no Gamepad API', () => {
    expect(hasGamepad(fakeWindow())).toBe(false)
    expect(hasGamepad(fakeWindow({ pads: [{ connected: false }] }))).toBe(false)
    expect(hasGamepad(fakeWindow({ getGamepads: false }))).toBe(false)
  })
})

describe('subscribeGamepads', () => {
  it('listens for gamepads connecting and disconnecting until cleaned up', () => {
    const target = fakeWindow()
    const listener = () => undefined
    const cleanup = subscribeGamepads(listener, target)
    expect(target.addEventListener).toHaveBeenCalledWith('gamepadconnected', listener)
    expect(target.addEventListener).toHaveBeenCalledWith('gamepaddisconnected', listener)
    cleanup()
    expect(target.removeEventListener).toHaveBeenCalledWith('gamepadconnected', listener)
    expect(target.removeEventListener).toHaveBeenCalledWith('gamepaddisconnected', listener)
  })
})
