import type { DmgPalette } from '../emulator/types.ts'

type Shades = readonly [number, number, number, number]

/** One set of shades for the background and both sprite palettes. */
function single(shades: Shades): DmgPalette {
  return [...shades, ...shades, ...shades]
}

/** Background, then sprite palettes 0 and 1. */
function layered(background: Shades, sprites0: Shades, sprites1: Shades): DmgPalette {
  return [...background, ...sprites0, ...sprites1]
}

// Shades the Game Boy Color's palettes share, lightest first.
const BROWN: Shades = [0xffffff, 0xffad63, 0x843100, 0x000000]
const RED: Shades = [0xffffff, 0xff8484, 0x943a3a, 0x000000]
const GREEN: Shades = [0xffffff, 0x7bff31, 0x008400, 0x000000]
const BLUE: Shades = [0xffffff, 0x63a5ff, 0x0000ff, 0x000000]

/**
 * The colours original Game Boy games can be shown in (see DmgPalette),
 * lightest shade first: the grey every core shows by default, the screens
 * of the Game Boy models without colour, then the palettes the Game Boy
 * Color's boot ROM offers for them (chosen there by holding a direction,
 * plus A or B, on its logo screen), several of which colour sprites apart
 * from the background.
 */
export const PALETTES = [
  {
    label: 'Gray',
    value: 'gray',
    group: 'classic',
    colors: single([0xffffff, 0xaaaaaa, 0x555555, 0x000000]),
  },
  {
    label: 'Game Boy',
    value: 'dmg',
    group: 'classic',
    colors: single([0xc6de8c, 0x84a563, 0x396139, 0x081810]),
  },
  {
    label: 'Pocket',
    value: 'pocket',
    group: 'classic',
    colors: single([0xc2ce93, 0x818d66, 0x3a4c3a, 0x07100e]),
  },
  {
    label: 'Light',
    value: 'light',
    group: 'classic',
    colors: single([0x7fe2c3, 0x56b495, 0x357862, 0x0a1c15]),
  },
  // Up
  { label: 'Brown', value: 'brown', group: 'color', colors: single(BROWN) },
  // Up + B
  {
    label: 'Dark Brown',
    value: 'dark-brown',
    group: 'color',
    colors: layered([0xffe6c5, 0xce9c84, 0x846b29, 0x5a3108], BROWN, BROWN),
  },
  // Up + A
  { label: 'Red', value: 'red', group: 'color', colors: layered(RED, GREEN, BLUE) },
  // Down + A
  {
    label: 'Orange',
    value: 'orange',
    group: 'color',
    colors: single([0xffffff, 0xffff00, 0xff0000, 0x000000]),
  },
  // Down + B
  {
    label: 'Yellow',
    value: 'yellow',
    group: 'color',
    colors: layered([0xffffff, 0xffff00, 0x7b4a00, 0x000000], BLUE, GREEN),
  },
  // Down
  {
    label: 'Pastel',
    value: 'pastel',
    group: 'color',
    colors: single([0xffffa5, 0xff9494, 0x9494ff, 0x000000]),
  },
  // Right
  {
    label: 'Green',
    value: 'green',
    group: 'color',
    colors: single([0xffffff, 0x52ff00, 0xff4200, 0x000000]),
  },
  // Right + A
  {
    label: 'Dark Green',
    value: 'dark-green',
    group: 'color',
    colors: layered([0xffffff, 0x7bff31, 0x0063c5, 0x000000], RED, RED),
  },
  // Left
  { label: 'Blue', value: 'blue', group: 'color', colors: layered(BLUE, RED, GREEN) },
  // Left + A
  {
    label: 'Dark Blue',
    value: 'dark-blue',
    group: 'color',
    colors: layered([0xffffff, 0x8c8cde, 0x52528c, 0x000000], RED, BROWN),
  },
  // Right + B
  {
    label: 'Inverted',
    value: 'inverted',
    group: 'color',
    colors: single([0x000000, 0x008484, 0xffde00, 0xffffff]),
  },
] as const satisfies readonly {
  label: string
  value: string
  group: 'classic' | 'color'
  colors: DmgPalette
}[]
export type PaletteId = (typeof PALETTES)[number]['value']
export type PaletteOption = (typeof PALETTES)[number]

export const DEFAULT_PALETTE: PaletteId = 'gray'

export function isPaletteId(value: unknown): value is PaletteId {
  return PALETTES.some((palette) => palette.value === value)
}

export function findPalette(id: PaletteId): PaletteOption {
  return PALETTES.find((palette) => palette.value === id) ?? PALETTES[0]
}

/** A colour of a palette, for CSS. */
export function cssColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`
}
