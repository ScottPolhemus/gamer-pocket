import { describe, expect, it } from 'vitest'

import { nextInDirection, type Box } from '../../src/input/spatialNav.ts'

const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
})

// The pause menu: a mute button top right, a 3×2 grid of tiles with one in
// the second row, and Resume across the bottom.
const layout = {
  mute: box(260, 10, 32, 32),
  restart: box(10, 50, 90, 58),
  save: box(108, 50, 90, 58),
  change: box(206, 50, 90, 58),
  settings: box(10, 116, 90, 58),
  resume: box(10, 230, 286, 40),
}
type Name = keyof typeof layout

function next(from: Name, direction: 'up' | 'down' | 'left' | 'right'): Name | null {
  const candidates = (Object.keys(layout) as Name[])
    .filter((name) => name !== from)
    .map((name) => ({ box: layout[name], item: name }))
  return nextInDirection(layout[from], candidates, direction)
}

describe('nextInDirection', () => {
  it('moves along a row', () => {
    expect(next('restart', 'right')).toBe('save')
    expect(next('save', 'right')).toBe('change')
    expect(next('change', 'left')).toBe('save')
  })

  it('moves along a column', () => {
    expect(next('restart', 'down')).toBe('settings')
    expect(next('settings', 'up')).toBe('restart')
  })

  it('stays put at an edge', () => {
    expect(next('restart', 'left')).toBeNull()
    expect(next('resume', 'down')).toBeNull()
  })

  it('reaches a control that is out of line, nearest first', () => {
    // Nothing below "change": the bottom button is the nearest below.
    expect(next('change', 'down')).toBe('resume')
    // From the wide bottom button, up goes to the nearest row above.
    expect(next('resume', 'up')).toBe('settings')
  })

  it('prefers controls in line over nearer ones to the side', () => {
    // Up from "change" is the mute button, which overlaps it horizontally.
    expect(next('change', 'up')).toBe('mute')
    expect(next('mute', 'down')).toBe('change')
  })

  it('keeps to the row moving left or right, over a nearer control in another row', () => {
    // The settings menu: Back and Mute in the header, colour swatches below.
    const settings = {
      back: box(10, 10, 32, 32),
      mute: box(278, 10, 32, 32),
      swatches: [box(10, 52, 22, 22), box(250, 52, 22, 22), box(282, 52, 22, 22)],
    }
    const candidates = [settings.back, ...settings.swatches].map((b) => ({ box: b, item: b }))
    expect(nextInDirection(settings.mute, candidates, 'left')).toBe(settings.back)
    // With nothing in the row, the nearest one in another.
    const below = settings.swatches.map((b) => ({ box: b, item: b }))
    expect(nextInDirection(settings.mute, below, 'left')).toBe(settings.swatches[1])
  })

  it('ignores controls level with the current one when moving up or down', () => {
    expect(next('save', 'down')).toBe('settings')
  })
})
