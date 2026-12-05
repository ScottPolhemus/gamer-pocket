import type { ButtonName } from '../emulator/types.ts'
import type { ControlGroup, ControlShape } from './controlLayout.ts'

/** Touches are treated as circles of this radius (CSS px) for forgiving input. */
export const FINGER_RADIUS = 25

export interface Point {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Whether a finger at `point` touches `shape`, drawn at `scale` from `origin`. */
export function touchesShape(
  point: Point,
  shape: ControlShape,
  origin: Point,
  scale: number,
): boolean {
  if (shape.type === 'circle') {
    const dx = point.x - (origin.x + shape.x * scale)
    const dy = point.y - (origin.y + shape.y * scale)
    const reach = shape.r * scale + FINGER_RADIUS
    return dx * dx + dy * dy <= reach * reach
  }

  const left = origin.x + shape.x * scale
  const top = origin.y + shape.y * scale
  const nearestX = Math.max(left, Math.min(point.x, left + shape.w * scale))
  const nearestY = Math.max(top, Math.min(point.y, top + shape.h * scale))
  const dx = point.x - nearestX
  const dy = point.y - nearestY
  return dx * dx + dy * dy <= FINGER_RADIUS * FINGER_RADIUS
}

/** Buttons of `group` (rendered into `rect`) under a finger at `point`. */
export function buttonsAt(point: Point, group: ControlGroup, rect: Rect): ButtonName[] {
  const scale = rect.width / group.width
  return group.controls
    .filter((control) => touchesShape(point, control.shape, rect, scale))
    .map((control) => control.button)
}
