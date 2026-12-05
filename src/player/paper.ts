import { SCREEN_WIDTH, type PrintedStrip } from '../emulator/types.ts'

/** A page of Game Boy Printer paper: RGBA8888 pixels. */
export interface Page {
  pixels: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
}

/**
 * Rows of paper fed per line of margin. Like SameBoy's own frontends, each
 * line of margin is drawn as one row of blank paper.
 */
const ROWS_PER_MARGIN_LINE = 1
const PAPER = 0xff

/**
 * Joins strips printed one after another into a page. Margins between
 * strips are blank paper; margins at the page's edges are left out. Returns
 * null if nothing was printed (paper feeds alone).
 */
export function joinStrips(strips: readonly PrintedStrip[]): Page | null {
  const parts: { strip: PrintedStrip; gap: number }[] = []
  let feed = 0
  for (const strip of strips) {
    if (parts.length) feed += strip.topMargin
    if (strip.height > 0) {
      parts.push({ strip, gap: parts.length ? feed * ROWS_PER_MARGIN_LINE : 0 })
      feed = 0
    }
    if (parts.length) feed += strip.bottomMargin
  }
  if (!parts.length) return null

  const width = SCREEN_WIDTH
  const height = parts.reduce((sum, { strip, gap }) => sum + gap + strip.height, 0)
  const pixels = new Uint8ClampedArray(width * height * 4).fill(PAPER)
  let row = 0
  for (const { strip, gap } of parts) {
    row += gap
    pixels.set(strip.pixels, row * width * 4)
    row += strip.height
  }
  return { pixels, width, height }
}

/** Encodes a page as PNG (main thread). */
export function encodePng({ pixels, width, height }: Page): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('No 2D canvas context'))
  context.putImageData(new ImageData(pixels, width, height), 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Could not encode the printout'))
    }, 'image/png')
  })
}
