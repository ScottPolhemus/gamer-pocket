import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Rumble, type RumbleActuator, type RumbleNavigator } from '../../src/input/Rumble.ts'

function actuator() {
  return {
    playEffect: vi.fn<RumbleActuator['playEffect']>(() => Promise.resolve('complete')),
    reset: vi.fn<RumbleActuator['reset']>(() => Promise.resolve('complete')),
  }
}

function setup({
  pads = [] as ({ vibrationActuator?: RumbleActuator | null } | null)[],
  active = true,
  enabled = true,
} = {}) {
  const vibrate = vi.fn<(pattern: number | number[]) => boolean>(() => true)
  const navigator: RumbleNavigator = {
    getGamepads: () => pads,
    vibrate,
    userActivation: { hasBeenActive: active },
  }
  const settings = { enabled }
  const rumble = new Rumble({ navigator, enabled: () => settings.enabled })
  return { rumble, vibrate, settings }
}

describe('Rumble', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('plays the strength on every gamepad that can rumble, until it stops', () => {
    const pad1 = actuator()
    const pad2 = actuator()
    const { rumble, vibrate } = setup({
      pads: [
        { vibrationActuator: pad1 },
        null,
        { vibrationActuator: null },
        { vibrationActuator: pad2 },
      ],
    })

    rumble.set(0.5)
    const effect = { duration: 200, strongMagnitude: 0.5, weakMagnitude: 0.5 }
    expect(pad1.playEffect).toHaveBeenCalledExactlyOnceWith('dual-rumble', effect)
    expect(pad2.playEffect).toHaveBeenCalledExactlyOnceWith('dual-rumble', effect)
    expect(vibrate).not.toHaveBeenCalled()

    // Renewed while it lasts.
    vi.advanceTimersByTime(250)
    expect(pad1.playEffect).toHaveBeenCalledTimes(3)

    rumble.set(1)
    expect(pad1.playEffect).toHaveBeenLastCalledWith('dual-rumble', {
      duration: 200,
      strongMagnitude: 1,
      weakMagnitude: 1,
    })

    rumble.set(0)
    expect(pad1.reset).toHaveBeenCalledOnce()
    expect(pad2.reset).toHaveBeenCalledOnce()
    const calls = pad1.playEffect.mock.calls.length
    vi.advanceTimersByTime(1000)
    expect(pad1.playEffect).toHaveBeenCalledTimes(calls)
  })

  it('ignores repeats', () => {
    const pad = actuator()
    const { rumble } = setup({ pads: [{ vibrationActuator: pad }] })
    rumble.set(0)
    expect(pad.reset).not.toHaveBeenCalled()
    rumble.set(1)
    rumble.set(1)
    expect(pad.playEffect).toHaveBeenCalledOnce()
  })

  it('vibrates the device when no gamepad can rumble, in pulses as long as the strength', () => {
    const { rumble, vibrate } = setup({ pads: [{}] })
    rumble.set(0.25)
    expect(vibrate).toHaveBeenLastCalledWith(25)
    vi.advanceTimersByTime(100)
    expect(vibrate).toHaveBeenCalledTimes(2)

    rumble.set(1)
    expect(vibrate).toHaveBeenLastCalledWith(200)

    rumble.set(0)
    expect(vibrate).toHaveBeenLastCalledWith(0)
  })

  it("doesn't vibrate the device before the page is used", () => {
    const { rumble, vibrate } = setup({ active: false })
    rumble.set(1)
    rumble.set(0)
    expect(vibrate).not.toHaveBeenCalled()
  })

  it('stays still when turned off', () => {
    const pad = actuator()
    const { rumble, vibrate, settings } = setup({
      pads: [{ vibrationActuator: pad }],
      enabled: false,
    })
    rumble.set(1)
    expect(pad.playEffect).not.toHaveBeenCalled()
    expect(vibrate).not.toHaveBeenCalled()

    settings.enabled = true
    rumble.set(1)
    expect(pad.playEffect).toHaveBeenCalledOnce()
  })

  it('works without the Gamepad or Vibration APIs', () => {
    const rumble = new Rumble({ navigator: {} })
    rumble.set(1)
    vi.advanceTimersByTime(500)
    rumble.set(0)
    rumble.tick()
  })

  it('ticks the device very slightly', () => {
    const { rumble, vibrate } = setup()
    rumble.tick()
    expect(vibrate).toHaveBeenCalledExactlyOnceWith(8)
  })

  it("doesn't tick before the page is used, or over the device's rumble", () => {
    const idle = setup({ active: false })
    idle.rumble.tick()
    expect(idle.vibrate).not.toHaveBeenCalled()

    const { rumble, vibrate } = setup()
    rumble.set(1)
    vibrate.mockClear()
    rumble.tick()
    expect(vibrate).not.toHaveBeenCalled()
  })
})
