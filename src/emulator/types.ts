/**
 * Core-agnostic emulator abstraction.
 *
 * Everything above this interface (worker host, player, UI) is independent of
 * the emulator implementation. To add a core, implement `EmulatorCore`, add
 * its id to `CORES` and register it in `worker/cores.ts`. Save states are
 * tagged with `EmulatorCore.id` because their format is core-specific;
 * battery saves (SRAM) are portable.
 *
 * Implementations must not depend on DOM APIs: they run inside a Worker.
 */

/**
 * The emulator cores the app ships, in menu order:
 * - SameBoy (the default): the most accurate, especially for Game Boy Color.
 *   The only core wired to the device's sensors (the Game Boy Camera and
 *   MBC7 accelerometer cartridges) and to the Game Boy Printer.
 * - binjgb: the smallest and fastest; suits embeds where size matters most.
 *   The only core without rumble.
 * - mGBA: kept for its Game Boy Advance core, should the app support GBA.
 */
export const CORES = [
  { id: 'sameboy', label: 'SameBoy', accessories: true, rumble: true },
  { id: 'binjgb', label: 'binjgb', accessories: false, rumble: false },
  { id: 'mgba', label: 'mGBA', accessories: false, rumble: true },
] as const
export type CoreId = (typeof CORES)[number]['id']
export const DEFAULT_CORE: CoreId = 'sameboy'

export function isCoreId(value: unknown): value is CoreId {
  return CORES.some((core) => core.id === value)
}

/** The core games with sensor cartridges run on when another is selected. */
export const ACCESSORY_CORE: CoreId = 'sameboy'

export function supportsAccessories(id: CoreId): boolean {
  return CORES.some((core) => core.id === id && core.accessories)
}

/** Whether the core drives the motor of rumble cartridges (MBC5 + RUMBLE). */
export function supportsRumble(id: CoreId): boolean {
  return CORES.some((core) => core.id === id && core.rumble)
}

export const SCREEN_WIDTH = 160
export const SCREEN_HEIGHT = 144

/** The Game Boy Camera's image size. */
export const CAMERA_WIDTH = 128
export const CAMERA_HEIGHT = 112

/**
 * The colours original Game Boy games are shown in: 12 0xRRGGBB colours,
 * the background's shades 0 (lightest) to 3, then those of object (sprite)
 * palettes 0 and 1. Game Boy Color games choose their own colours.
 */
export type DmgPalette = readonly number[]
export const DMG_PALETTE_LENGTH = 12

/** A strip of paper printed by the Game Boy Printer. */
export interface PrintedStrip {
  /** RGBA8888 pixels, SCREEN_WIDTH wide (may be empty: a paper feed alone). */
  pixels: Uint8ClampedArray<ArrayBuffer>
  height: number
  /** Lines of paper fed before and after printing (0-15). */
  topMargin: number
  bottomMargin: number
}

export const BUTTONS = ['right', 'left', 'up', 'down', 'a', 'b', 'select', 'start'] as const
export type ButtonName = (typeof BUTTONS)[number]

/** Bit for each button in a joypad mask (matches native/gamer_pocket.c). */
export const BUTTON_BITS: Readonly<Record<ButtonName, number>> = {
  right: 1 << 0,
  left: 1 << 1,
  up: 1 << 2,
  down: 1 << 3,
  a: 1 << 4,
  b: 1 << 5,
  select: 1 << 6,
  start: 1 << 7,
}

export function buttonsToMask(buttons: Iterable<ButtonName>): number {
  let mask = 0
  for (const button of buttons) mask |= BUTTON_BITS[button]
  return mask
}

export interface EmulatorCore {
  /** Stable identifier for the core; used to tag core-specific save states. */
  readonly id: CoreId
  /** Output sample rate of `takeAudio()`, in Hz. */
  readonly sampleRate: number

  /** Loads a ROM and powers on. Replaces any previously loaded ROM. */
  loadRom(rom: Uint8Array): void
  /** Power-cycles the currently loaded ROM. Battery RAM is reset too. */
  reset(): void
  /** Releases the loaded ROM. */
  unload(): void
  readonly loaded: boolean

  /**
   * Emulates `seconds` of real time. Returns the number of video frames
   * completed. Throws if the emulated CPU crashes.
   */
  advance(seconds: number): number
  /**
   * RGBA8888 pixels of the most recently completed frame (SCREEN_WIDTH ×
   * SCREEN_HEIGHT), never one partly drawn. The returned view may change on
   * the next call into the core.
   */
  frameBuffer(): Uint8ClampedArray<ArrayBuffer>
  /** Interleaved stereo samples generated since the previous call. */
  takeAudio(): Float32Array<ArrayBuffer>

  setButtons(mask: number): void
  /**
   * The tilt of an MBC7 cartridge's accelerometer, in g (see
   * native/sameboy_wrapper.c for the axes). Ignored by other cartridges and
   * by cores without accessory support.
   */
  setAccelerometer(x: number, y: number): void
  /**
   * What a Game Boy Camera cartridge's sensor sees: CAMERA_WIDTH ×
   * CAMERA_HEIGHT luminance bytes (0 dark, 255 bright), or null for no
   * camera (noise). Ignored by other cartridges and cores.
   */
  setCameraImage(pixels: Uint8Array | null): void
  /** Whether the core can blend frames (see setFrameBlending). */
  readonly supportsFrameBlending: boolean
  /**
   * Blends each frame shown with the one before, as the slow LCDs of real
   * Game Boys did (smoothing flickering sprites). Ignored by cores that don't
   * support it.
   */
  setFrameBlending(enabled: boolean): void
  /**
   * Sets the colours of original Game Boy games (see DmgPalette), from the
   * next frame on, for the game loaded and those loaded later. Save states
   * don't carry them.
   */
  setPalette(colors: DmgPalette): void
  /**
   * Strips printed on the Game Boy Printer (always connected to the link
   * port) since the previous call. Empty for cores without accessories.
   */
  takePrints(): PrintedStrip[]
  /**
   * How hard a rumble cartridge's motor ran over the last video frame, from
   * 0 (off) to 1 (on throughout); games vary the strength by pulsing it.
   * Always 0 for other cartridges and for cores without rumble.
   */
  rumble(): number

  /** Size of battery-backed cartridge RAM, or 0 if the cartridge has none. */
  readonly saveRamSize: number
  readSaveRam(): Uint8Array<ArrayBuffer>
  /** Loads battery RAM. Data of the wrong size is truncated or zero-padded. */
  writeSaveRam(data: Uint8Array): void
  /** True if the game wrote to battery RAM since the previous call. */
  consumeSaveRamDirty(): boolean

  saveState(): Uint8Array<ArrayBuffer>
  /** Throws if the state is invalid or from an incompatible core version. */
  loadState(state: Uint8Array): void
}
