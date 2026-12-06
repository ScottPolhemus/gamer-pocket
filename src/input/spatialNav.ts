/** Picks where focus moves when the D-pad or an arrow key is pressed. */

export type Direction = 'up' | 'down' | 'left' | 'right'

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** Boxes may overlap their neighbour by this much (rounding, borders). */
const TOLERANCE = 2
/** How much sideways distance counts against a candidate, per unit of forward distance. */
const CROSS_WEIGHT = 2

/** The candidate nearest `from` in `direction`, or null if none lies that way. */
export function nextInDirection<T>(
  from: Box,
  candidates: readonly { box: Box; item: T }[],
  direction: Direction,
): T | null {
  const vertical = direction === 'up' || direction === 'down'
  const forward = direction === 'down' || direction === 'right'

  let best: { item: T; score: number; offset: number } | null = null
  for (const { box, item } of candidates) {
    // Distance ahead of `from`, edge to edge; behind or level doesn't count.
    const ahead = vertical
      ? forward
        ? box.top - from.bottom
        : from.top - box.bottom
      : forward
        ? box.left - from.right
        : from.left - box.right
    if (ahead < -TOLERANCE) continue

    // Distance to the side, edge to edge (0 when they line up).
    const cross = vertical
      ? Math.max(0, box.left - from.right, from.left - box.right)
      : Math.max(0, box.top - from.bottom, from.top - box.bottom)
    const score = Math.max(0, ahead) + CROSS_WEIGHT * cross
    // Among equals, the one whose centre is most nearly in line.
    const offset = vertical
      ? Math.abs((box.left + box.right) / 2 - (from.left + from.right) / 2)
      : Math.abs((box.top + box.bottom) / 2 - (from.top + from.bottom) / 2)

    if (!best || score < best.score || (score === best.score && offset < best.offset)) {
      best = { item, score, offset }
    }
  }
  return best?.item ?? null
}
