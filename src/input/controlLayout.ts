import type { ButtonName } from '../emulator/types.ts'

/**
 * On-screen control geometry, in design units (rendered at ½ scale, or ⅓ in
 * the compact landscape layout). Shared by rendering and hit-testing.
 */
export type ControlShape =
  | { type: 'circle'; x: number; y: number; r: number } // centre + radius
  | { type: 'pill'; x: number; y: number; w: number; h: number } // top-left + size

export interface Control {
  button: ButtonName
  shape: ControlShape
}

export type ControlGroupId = 'dpad' | 'actions' | 'options'

export interface ControlGroup {
  id: ControlGroupId
  width: number
  height: number
  controls: readonly Control[]
}

const LARGE_R = 75
const SMALL_R = 50
const PAD = SMALL_R * 2 * 3
const PILL_W = 100
const PILL_H = 30
const PILL_GAP = 30

export const CONTROL_GROUPS: readonly ControlGroup[] = [
  {
    id: 'actions',
    width: PAD,
    height: PAD,
    controls: [
      { button: 'a', shape: { type: 'circle', x: PAD - LARGE_R, y: LARGE_R * 1.5, r: LARGE_R } },
      { button: 'b', shape: { type: 'circle', x: LARGE_R, y: PAD - LARGE_R, r: LARGE_R } },
    ],
  },
  {
    id: 'options',
    width: PILL_W * 2 + PILL_GAP,
    height: PILL_H,
    controls: [
      { button: 'select', shape: { type: 'pill', x: 0, y: 0, w: PILL_W, h: PILL_H } },
      {
        button: 'start',
        shape: { type: 'pill', x: PILL_W + PILL_GAP, y: 0, w: PILL_W, h: PILL_H },
      },
    ],
  },
  {
    id: 'dpad',
    width: PAD,
    height: PAD,
    controls: [
      { button: 'up', shape: { type: 'circle', x: PAD / 2, y: SMALL_R, r: SMALL_R } },
      { button: 'down', shape: { type: 'circle', x: PAD / 2, y: PAD - SMALL_R, r: SMALL_R } },
      { button: 'left', shape: { type: 'circle', x: SMALL_R, y: PAD / 2, r: SMALL_R } },
      { button: 'right', shape: { type: 'circle', x: PAD - SMALL_R, y: PAD / 2, r: SMALL_R } },
    ],
  },
]
