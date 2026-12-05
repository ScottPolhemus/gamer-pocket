import type { ButtonName } from '../emulator/types.ts'

/** Keyboard layout, by physical key (KeyboardEvent.code). */
export const KEY_BINDINGS: Readonly<Record<string, ButtonName>> = {
  Enter: 'start',
  ShiftLeft: 'select',
  ShiftRight: 'select',

  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',

  Space: 'a',
  AltLeft: 'a',
  AltRight: 'a',
  KeyX: 'a',
  KeyL: 'a',
  Quote: 'a',
  Slash: 'a',
  Comma: 'a',

  KeyZ: 'b',
  KeyK: 'b',
  KeyM: 'b',
  Semicolon: 'b',
  Period: 'b',
  ControlLeft: 'b',
  ControlRight: 'b',
  MetaLeft: 'b',
  MetaRight: 'b',
  ContextMenu: 'b',
}
