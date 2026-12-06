import type { RumbleDriver } from '../player/PlayerController.ts'

/** The parts of a gamepad's vibration motors that are used (a seam for tests). */
export type RumbleActuator = Pick<GamepadHapticActuator, 'playEffect' | 'reset'>

/** The parts of Navigator that are used (a seam for tests). */
export interface RumbleNavigator {
  /** Missing in insecure contexts and some browsers. */
  getGamepads?: () => readonly ({ vibrationActuator?: RumbleActuator | null } | null)[]
  /** The device's own vibration motor (Android); missing on iOS. */
  vibrate?: (pattern: number | number[]) => boolean
  /** Browsers only allow vibrate() once the page has been interacted with. */
  userActivation?: { hasBeenActive: boolean }
}

export interface RumbleOptions {
  navigator?: RumbleNavigator
  /** Whether rumble is on (the player can turn it off); read on each change. */
  enabled?: () => boolean
}

/**
 * Effects are this long, and renewed every REFRESH_MS while the motor runs,
 * so a gamepad stops by itself soon after the page stops renewing them (if
 * it's hidden or closed mid-rumble).
 */
const EFFECT_MS = 200
const REFRESH_MS = 100
/** A tap on the on-screen controls: just long enough to feel. */
const TICK_MS = 8

/**
 * Plays a rumble cartridge's motor on the player's gamepads, through the
 * Gamepad API's dual-rumble effect, at the strength the game runs it.
 *
 * With no gamepad that can rumble, the device itself vibrates where it can
 * (Android phones). Its motor has no strength setting, so a weaker rumble
 * is a shorter pulse in each REFRESH_MS, as games do with the cartridge's.
 */
export class Rumble implements RumbleDriver {
  private readonly navigator: RumbleNavigator | undefined
  private readonly enabled: () => boolean
  private strength = 0
  private timer: ReturnType<typeof setInterval> | undefined
  /** Gamepads playing an effect, to stop. */
  private readonly playing = new Set<RumbleActuator>()
  private deviceVibrating = false

  constructor({ navigator = globalThis.navigator, enabled = () => true }: RumbleOptions = {}) {
    this.navigator = navigator
    this.enabled = enabled
  }

  set(strength: number): void {
    const next = this.enabled() ? Math.min(Math.max(strength, 0), 1) : 0
    if (next === this.strength) return
    this.strength = next
    if (next > 0) {
      this.play()
      this.timer ??= setInterval(() => {
        this.play()
      }, REFRESH_MS)
    } else {
      clearInterval(this.timer)
      this.timer = undefined
      this.stop()
    }
  }

  /**
   * A very slight tick of the device's own motor, for a tap on the
   * on-screen controls. Skipped while a rumble cartridge runs the motor, so
   * it doesn't cut the rumble short.
   */
  tick(): void {
    const nav = this.navigator
    if (this.deviceVibrating || !nav?.vibrate || nav.userActivation?.hasBeenActive === false) return
    nav.vibrate(TICK_MS)
  }

  private actuators(): RumbleActuator[] {
    const pads = this.navigator?.getGamepads?.() ?? []
    const actuators: RumbleActuator[] = []
    for (const pad of pads) {
      // Typed as always present, but null or missing where unsupported.
      const actuator = pad?.vibrationActuator
      if (typeof actuator?.playEffect === 'function') actuators.push(actuator)
    }
    return actuators
  }

  private play(): void {
    const { strength } = this
    const actuators = this.actuators()
    for (const actuator of actuators) {
      this.playing.add(actuator)
      // Rejected if the gamepad disconnects or can't play it: nothing to do.
      actuator
        .playEffect('dual-rumble', {
          duration: EFFECT_MS,
          strongMagnitude: strength,
          weakMagnitude: strength,
        })
        .catch(() => undefined)
    }
    if (!actuators.length) this.vibrateDevice(strength)
    else if (this.deviceVibrating) this.stopDevice()
  }

  private vibrateDevice(strength: number): void {
    const nav = this.navigator
    if (!nav?.vibrate || nav.userActivation?.hasBeenActive === false) return
    // A full-strength rumble runs past the next renewal, so it doesn't stutter.
    const ms = strength >= 1 ? EFFECT_MS : Math.max(1, Math.round(strength * REFRESH_MS))
    this.deviceVibrating = nav.vibrate(ms)
  }

  private stopDevice(): void {
    this.deviceVibrating = false
    this.navigator?.vibrate?.(0)
  }

  private stop(): void {
    for (const actuator of this.playing) actuator.reset().catch(() => undefined)
    this.playing.clear()
    if (this.deviceVibrating) this.stopDevice()
  }
}
