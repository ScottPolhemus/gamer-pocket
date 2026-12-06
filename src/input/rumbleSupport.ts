/**
 * Whether rumble can be felt: on a connected gamepad, or on the device
 * itself (see Rumble).
 */

/** The parts of Window that are used (a seam for tests). */
export interface RumbleSupportTarget {
  navigator: {
    /** Missing in insecure contexts and some browsers. */
    getGamepads?: () => readonly ({ connected: boolean } | null)[]
    /** The Vibration API; missing on iOS. */
    vibrate?: unknown
  }
  matchMedia: (query: string) => { matches: boolean }
  addEventListener: (type: string, listener: () => void) => void
  removeEventListener: (type: string, listener: () => void) => void
}

/**
 * Whether the device itself can vibrate: it has the Vibration API and a
 * touch screen. Desktop Chrome has the API too, but no motor to run.
 */
export function canVibrateDevice(target: RumbleSupportTarget = window): boolean {
  return (
    typeof target.navigator.vibrate === 'function' && target.matchMedia('(pointer: coarse)').matches
  )
}

/** Whether a gamepad is connected (browsers only reveal one once it's used). */
export function hasGamepad(target: RumbleSupportTarget = window): boolean {
  const pads = target.navigator.getGamepads?.() ?? []
  return pads.some((pad) => pad?.connected)
}

/** Calls back when a gamepad connects or disconnects. Returns a cleanup function. */
export function subscribeGamepads(
  listener: () => void,
  target: RumbleSupportTarget = window,
): () => void {
  target.addEventListener('gamepadconnected', listener)
  target.addEventListener('gamepaddisconnected', listener)
  return () => {
    target.removeEventListener('gamepadconnected', listener)
    target.removeEventListener('gamepaddisconnected', listener)
  }
}
