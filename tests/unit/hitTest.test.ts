import { describe, expect, it } from 'vitest'

import { CONTROL_GROUPS } from '../../src/input/controlLayout.ts'
import { buttonsAt, FINGER_RADIUS } from '../../src/input/hitTest.ts'

const group = (id: string) => {
  const found = CONTROL_GROUPS.find((g) => g.id === id)
  if (!found) throw new Error(id)
  return found
}

describe('buttonsAt', () => {
  const dpad = group('dpad')
  // Rendered at half scale, at (100, 200).
  const rect = { x: 100, y: 200, width: dpad.width / 2, height: dpad.height / 2 }

  it('hits the button under the finger', () => {
    // "up" is centred at (150, 50) design units → (75, 25) px.
    expect(buttonsAt({ x: 175, y: 225 }, dpad, rect)).toEqual(['up'])
  })

  it('is forgiving by the finger radius', () => {
    // "left" has radius 25 px at half scale; just inside radius + finger.
    expect(buttonsAt({ x: 125 - 25 - FINGER_RADIUS + 1, y: 275 }, dpad, rect)).toEqual(['left'])
    expect(buttonsAt({ x: 125 - 25 - FINGER_RADIUS - 1, y: 275 }, dpad, rect)).toEqual([])
  })

  it('can press diagonals between two buttons', () => {
    expect(buttonsAt({ x: 205, y: 245 }, dpad, rect).sort()).toEqual(['right', 'up'])
  })

  it('scales with the rendered size', () => {
    const third = { x: 0, y: 0, width: dpad.width / 3, height: dpad.height / 3 }
    expect(buttonsAt({ x: 50, y: 50 / 3 }, dpad, third)).toEqual(['up'])
  })

  it('hit-tests pills as rounded rectangles', () => {
    const options = group('options')
    const optionsRect = { x: 0, y: 0, width: options.width / 2, height: options.height / 2 }
    expect(buttonsAt({ x: 10, y: 7 }, options, optionsRect)).toEqual(['select'])
    expect(buttonsAt({ x: 100, y: 7 }, options, optionsRect)).toEqual(['start'])
  })
})
