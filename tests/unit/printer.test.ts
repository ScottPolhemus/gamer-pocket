import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

import { SCREEN_WIDTH, type PrintedStrip } from '../../src/emulator/types.ts'
import type { PrintoutRecord } from '../../src/player/GameLibrary.ts'
import { joinStrips, type Page } from '../../src/player/paper.ts'
import { PrinterTray } from '../../src/player/PrinterTray.ts'

const BLACK = 0

function strip(height: number, topMargin = 0, bottomMargin = 0, shade = BLACK): PrintedStrip {
  const pixels = new Uint8ClampedArray(SCREEN_WIDTH * height * 4).fill(shade)
  return { pixels, height, topMargin, bottomMargin }
}

/** The shade of each row of a page (its first pixel's red channel). */
function rows(page: Page | null): number[] {
  if (!page) return []
  return Array.from({ length: page.height }, (_, row) => page.pixels[row * page.width * 4] ?? -1)
}

describe('joinStrips', () => {
  it('stacks strips, with margins between them as blank paper', () => {
    const page = joinStrips([strip(2, 3, 0), strip(1, 2, 0, 85), strip(0, 0, 1)])
    expect(page?.width).toBe(SCREEN_WIDTH)
    // The first strip's top margin and the last feed are the page's edges.
    expect(rows(page)).toEqual([BLACK, BLACK, 255, 255, 85])
  })

  it('counts paper fed between strips', () => {
    expect(rows(joinStrips([strip(1, 0, 1), strip(0, 1, 1), strip(1)]))).toEqual([
      BLACK,
      255,
      255,
      255,
      BLACK,
    ])
  })

  it('returns null when only paper was fed', () => {
    expect(joinStrips([strip(0, 1, 1)])).toBeNull()
    expect(joinStrips([])).toBeNull()
  })
})

describe('PrinterTray', () => {
  const game = { id: 'game', title: 'Game' }
  let stored: Omit<PrintoutRecord, 'id'>[]
  let pages: Page[]
  let tray: PrinterTray
  let onPrinting: Mock<() => void>
  let onPrintout: Mock<(printout: PrintoutRecord) => void>

  beforeEach(() => {
    vi.useFakeTimers()
    onPrinting = vi.fn()
    onPrintout = vi.fn()
    stored = []
    pages = []
    tray = new PrinterTray({
      library: {
        addPrintout: (printout) => {
          stored.push(printout)
          return Promise.resolve({ ...printout, id: stored.length })
        },
      },
      encode: (page) => {
        pages.push(page)
        return Promise.resolve(new Blob(['png']))
      },
      onPrinting,
      onPrintout,
      idleMs: 1000,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('finishes a page when the paper is fed after printing', async () => {
    tray.add(strip(16), game)
    expect(onPrinting).toHaveBeenCalledTimes(1)
    tray.add(strip(16, 0, 3), game)
    await tray.flush()
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({ gameId: 'game', gameTitle: 'Game', width: 160, height: 32 })
    expect(onPrintout).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }))
  })

  it('finishes a page after a pause in printing', async () => {
    tray.add(strip(16), game)
    await vi.advanceTimersByTimeAsync(999)
    tray.add(strip(16), game)
    await vi.advanceTimersByTimeAsync(999)
    expect(stored).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(pages.map((page) => page.height)).toEqual([32])
  })

  it('stores nothing for paper feeds alone', async () => {
    tray.add(strip(0, 0, 2), game)
    await tray.flush()
    expect(stored).toHaveLength(0)
  })
})
