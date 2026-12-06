import { readFile } from 'node:fs/promises'

import { WasmCore } from '../../src/emulator/cores/WasmCore.ts'
import {
  BUTTON_BITS,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  type ButtonName,
} from '../../src/emulator/types.ts'
import type { ThemeColor } from '../../src/settings/schema.ts'
import { encodePng } from './png.ts'

type Rgb = readonly [number, number, number]

/** The theme colours' RGB values (they're CSS named colours). */
export const THEME_RGB: Readonly<Record<ThemeColor, Rgb>> = {
  rebeccapurple: [0x66, 0x33, 0x99],
  deeppink: [0xff, 0x14, 0x93],
  crimson: [0xdc, 0x14, 0x3c],
  gold: [0xff, 0xd7, 0x00],
  limegreen: [0x32, 0xcd, 0x32],
  seagreen: [0x2e, 0x8b, 0x57],
  teal: [0x00, 0x80, 0x80],
  deepskyblue: [0x00, 0xbf, 0xff],
  mediumblue: [0x00, 0x00, 0xcd],
  lightsteelblue: [0xb0, 0xc4, 0xde],
  black: [0x00, 0x00, 0x00],
}

/** A tiny RGBA canvas: enough for a banner and an icon. */
class Raster {
  readonly width: number
  readonly height: number
  readonly pixels: Uint8Array

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.pixels = new Uint8Array(width * height * 4)
  }

  /** Blends `color` at `alpha` (0 to 1) over the pixel. */
  blend(x: number, y: number, color: Rgb, alpha: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || alpha <= 0) return
    const i = (y * this.width + x) * 4
    const a = Math.min(alpha, 1)
    for (let c = 0; c < 3; c++) {
      this.pixels[i + c] = Math.round((this.pixels[i + c] ?? 0) * (1 - a) + (color[c] ?? 0) * a)
    }
    this.pixels[i + 3] = 255
  }

  /** Fills the canvas, `shade` giving each pixel's colour. */
  paint(shade: (x: number, y: number) => Rgb): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) this.blend(x, y, shade(x, y), 1)
    }
  }

  /** An antialiased shape, given each pixel's signed distance to its edge. */
  shape(
    box: { x: number; y: number; w: number; h: number },
    distance: (x: number, y: number) => number,
    color: Rgb,
    alpha = 1,
  ): void {
    for (let y = Math.floor(box.y); y < Math.ceil(box.y + box.h); y++) {
      for (let x = Math.floor(box.x); x < Math.ceil(box.x + box.w); x++) {
        const coverage = Math.max(0, Math.min(1, 0.5 - distance(x + 0.5, y + 0.5)))
        this.blend(x, y, color, coverage * alpha)
      }
    }
  }

  roundRect(x: number, y: number, w: number, h: number, r: number, color: Rgb, alpha = 1): void {
    this.shape(
      { x, y, w, h },
      (px, py) => {
        const dx = Math.max(x + r - px, px - (x + w - r), 0)
        const dy = Math.max(y + r - py, py - (y + h - r), 0)
        if (dx > 0 && dy > 0) return Math.hypot(dx, dy) - r
        return Math.max(x - px, px - (x + w), y - py, py - (y + h))
      },
      color,
      alpha,
    )
  }

  circle(cx: number, cy: number, r: number, color: Rgb, alpha = 1): void {
    this.shape(
      { x: cx - r - 1, y: cy - r - 1, w: 2 * r + 2, h: 2 * r + 2 },
      (px, py) => Math.hypot(px - cx, py - cy) - r,
      color,
      alpha,
    )
  }

  ring(cx: number, cy: number, r: number, width: number, color: Rgb, alpha = 1): void {
    const outer = r + width / 2
    this.shape(
      { x: cx - outer - 1, y: cy - outer - 1, w: 2 * outer + 2, h: 2 * outer + 2 },
      (px, py) => Math.abs(Math.hypot(px - cx, py - cy) - r) - width / 2,
      color,
      alpha,
    )
  }

  /** Copies RGBA `source` at `scale`× (nearest neighbour), its top left at (x, y). */
  blit(source: Uint8Array, sw: number, sh: number, x: number, y: number, scale: number): void {
    for (let sy = 0; sy < sh * scale; sy++) {
      for (let sx = 0; sx < sw * scale; sx++) {
        const i = (Math.floor(sy / scale) * sw + Math.floor(sx / scale)) * 4
        const color: Rgb = [source[i] ?? 0, source[i + 1] ?? 0, source[i + 2] ?? 0]
        this.blend(x + sx, y + sy, color, 1)
      }
    }
  }

  png(): Buffer {
    return encodePng(this.width, this.height, this.pixels)
  }
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]

/** Light from the top left, shade toward the bottom right (as the app's icon). */
function shaded(color: Rgb, x: number, y: number, size: number): Rgb {
  const t = (x + y) / (2 * size)
  return t < 0.5 ? mix(color, WHITE, 0.22 * (1 - t * 2)) : mix(color, BLACK, 0.28 * (t * 2 - 1))
}

/** The app's icon (four buttons) on the theme colour, as a 512px PNG. */
export function renderIcon(theme: ThemeColor): Buffer {
  const size = 512
  const raster = new Raster(size, size)
  raster.paint((x, y) => shaded(THEME_RGB[theme], x, y, size))
  for (const [x, y] of [
    [256, 108],
    [108, 256],
    [404, 256],
    [256, 404],
  ] as const) {
    raster.circle(x, y, 80, BLACK)
    // A faint rim keeps the buttons readable on dark themes.
    raster.ring(x, y, 80, 6, WHITE, 0.18)
  }
  return raster.png()
}

export interface BannerInput {
  /** Seconds of play before the screen is captured. */
  seconds: number
  /** Buttons held for a moment at given times (seconds), e.g. Start at the title screen. */
  press: readonly { at: number; buttons: readonly ButtonName[] }[]
  frameBlending: boolean
}

/** Plays the game on SameBoy and returns its screen (RGBA) after `input.seconds`. */
export async function captureScreen(
  rom: Uint8Array,
  wasmPath: URL,
  input: BannerInput,
): Promise<Uint8Array> {
  const module = await WebAssembly.compile(await readFile(wasmPath))
  const core = await WasmCore.create('sameboy', module, { sampleRate: 48000 })
  core.loadRom(rom)
  core.setFrameBlending(input.frameBlending)
  const FRAME = 1 / 60
  const HOLD = 0.2
  for (let t = 0; t < input.seconds; t += FRAME) {
    let mask = 0
    for (const { at, buttons } of input.press) {
      if (t >= at && t < at + HOLD) for (const button of buttons) mask |= BUTTON_BITS[button]
    }
    core.setButtons(mask)
    core.advance(FRAME)
    core.takeAudio()
  }
  const frame = new Uint8Array(core.frameBuffer())
  core.unload()
  return frame
}

/**
 * A 16:9 card banner (1280×720): the game's screen in a Game Boy bezel of
 * the theme colour, as in the app.
 */
export function renderBanner(screen: Uint8Array, theme: ThemeColor): Buffer {
  const width = 1280
  const height = 720
  const color = THEME_RGB[theme]
  const raster = new Raster(width, height)
  // The page: a dark shade of the theme, as behind the app's menus.
  const page = mix(color, BLACK, 0.7)
  raster.paint((_, y) => mix(page, BLACK, (y / height) * 0.35))

  const scale = 4
  const screenW = SCREEN_WIDTH * scale
  const screenH = SCREEN_HEIGHT * scale
  const border = 16
  const chin = 56
  const bezelW = screenW + border * 2
  const bezelH = screenH + border + chin
  const x = Math.round((width - bezelW) / 2)
  const y = Math.round((height - bezelH) / 2)
  // Shadow, then the bezel.
  raster.roundRect(x - 4, y + 8, bezelW + 8, bezelH + 8, 24, BLACK, 0.35)
  for (let row = 0; row < bezelH; row++) {
    const tint = shaded(color, 0, row, bezelH)
    raster.roundRect(x, y + row, bezelW, 1, 0, tint)
  }
  // Round the bezel's corners by painting the page back in.
  const radius = 16
  for (const [cx, cy] of [
    [x, y],
    [x + bezelW - radius, y],
    [x, y + bezelH - radius],
    [x + bezelW - radius, y + bezelH - radius],
  ] as const) {
    for (let py = cy; py < cy + radius; py++) {
      for (let px = cx; px < cx + radius; px++) {
        const ox = px < x + radius ? x + radius : x + bezelW - radius
        const oy = py < y + radius ? y + radius : y + bezelH - radius
        const d = Math.hypot(px + 0.5 - ox, py + 0.5 - oy) - radius
        raster.blend(
          px,
          py,
          mix(page, BLACK, (py / height) * 0.35),
          Math.max(0, Math.min(1, d + 0.5)),
        )
      }
    }
  }
  raster.blit(screen, SCREEN_WIDTH, SCREEN_HEIGHT, x + border, y + border, scale)
  return raster.png()
}
