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

interface Pick<T> {
  item: T
  score: number
  /** How far its centre is from `from`'s, across the direction (for ties). */
  offset: number
}

/**
 * The candidate nearest `from` in `direction`, or null if none lies that
 * way; sideways distance counts double. Left and right keep to the row:
 * a control level with `from` comes first, however far, over a nearer one
 * in another row. (Up and down move to the nearest row, even diagonally.)
 */
export function nextInDirection<T>(
  from: Box,
  candidates: readonly { box: Box; item: T }[],
  direction: Direction,
): T | null {
  const vertical = direction === 'up' || direction === 'down'
  const forward = direction === 'down' || direction === 'right'

  let best: Pick<T> | null = null
  let bestInLine: Pick<T> | null = null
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

    // Distance to the side, edge to edge; negative when they overlap.
    const gap = vertical
      ? Math.max(box.left - from.right, from.left - box.right)
      : Math.max(box.top - from.bottom, from.top - box.bottom)
    const cross = Math.max(0, gap)
    const score = Math.max(0, ahead) + CROSS_WEIGHT * cross
    // Among equals, the one whose centre is most nearly in line.
    const offset = vertical
      ? Math.abs((box.left + box.right) / 2 - (from.left + from.right) / 2)
      : Math.abs((box.top + box.bottom) / 2 - (from.top + from.bottom) / 2)

    const pick = { item, score, offset }
    const better = (than: Pick<T> | null) =>
      !than || score < than.score || (score === than.score && offset < than.offset)
    if (better(best)) best = pick
    if (!vertical && gap < -TOLERANCE && better(bestInLine)) bestInLine = pick
  }
  return (bestInLine ?? best)?.item ?? null
}
