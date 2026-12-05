import type { ButtonName } from '../emulator/types.ts'

/**
 * Game Boy buttons for the Gamepad API's standard layout
 * (https://w3c.github.io/gamepad/#remapping), by position like the Game
 * Boy's own: the right face button is A and the bottom one is B (on an Xbox
 * pad, B and A; on a PlayStation pad, ○ and ✕). The top and left buttons
 * double them, so either pair works.
 */
export const GAMEPAD_BUTTONS: Readonly<Record<number, ButtonName>> = {
  0: 'b', // Bottom
  1: 'a', // Right
  2: 'b', // Left
  3: 'a', // Top
  8: 'select', // Back / Share / −
  9: 'start', // Start / Options / +
  12: 'up',
  13: 'down',
  14: 'left',
  15: 'right',
}

/** How far the left stick must move to press a direction. */
const DPAD_THRESHOLD = 0.5
/** Right stick movement below this is ignored (sticks rarely rest at 0). */
const STICK_DEADZONE = 0.15

/** The subset of Gamepad that is read (a seam for tests). */
export type GamepadState = Pick<Gamepad, 'buttons' | 'axes'>

export interface GamepadReading {
  buttons: Set<ButtonName>
  /** The right stick, from -1 to 1 (x right, y down); 0 within the deadzone. */
  stick: { x: number; y: number }
}

/** Reads every connected gamepad: buttons combine, the strongest stick wins. */
export function readGamepads(pads: readonly (GamepadState | null)[]): GamepadReading {
  const buttons = new Set<ButtonName>()
  let stick = { x: 0, y: 0 }
  for (const pad of pads) {
    if (!pad) continue
    pad.buttons.forEach((button, index) => {
      const name = GAMEPAD_BUTTONS[index]
      if (name && button.pressed) buttons.add(name)
    })

    const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes
    if (lx <= -DPAD_THRESHOLD) buttons.add('left')
    if (lx >= DPAD_THRESHOLD) buttons.add('right')
    if (ly <= -DPAD_THRESHOLD) buttons.add('up')
    if (ly >= DPAD_THRESHOLD) buttons.add('down')

    if (Math.hypot(rx, ry) > Math.max(STICK_DEADZONE, Math.hypot(stick.x, stick.y))) {
      stick = { x: rx, y: ry }
    }
  }
  return { buttons, stick }
}
