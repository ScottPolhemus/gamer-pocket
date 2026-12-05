/** Game Boy cartridge header parsing (see https://gbdev.io/pandocs/The_Cartridge_Header.html). */

export const MIN_ROM_SIZE = 0x150
export const MAX_ROM_SIZE = 8 * 1024 * 1024

export type CgbSupport = 'none' | 'supported' | 'required'

/** A sensor built into the cartridge, fed by the device the game runs on. */
export type CartridgeSensor = 'accelerometer' | 'camera'

/** MBC7: Kirby Tilt 'n' Tumble, Command Master, ... */
export const CARTRIDGE_MBC7 = 0x22
/** The Game Boy Camera (Pocket Camera). */
export const CARTRIDGE_POCKET_CAMERA = 0xfc
/** MBC5 + RUMBLE (+ RAM (+ BATTERY)): a motor in the cartridge. */
const RUMBLE_TYPES = new Set([0x1c, 0x1d, 0x1e])

export interface CartridgeInfo {
  title: string
  cgb: CgbSupport
  cartridgeType: number
  hasBattery: boolean
  sensor: CartridgeSensor | null
  /** The cartridge has a rumble motor (Pokémon Pinball, Perfect Dark, ...). */
  rumble: boolean
}

const BATTERY_TYPES = new Set([
  0x03, 0x06, 0x09, 0x0d, 0x0f, 0x10, 0x13, 0x1b, 0x1e, 0x22, 0xfc, 0xfe, 0xff,
])

export class InvalidRomError extends Error {
  override name = 'InvalidRomError'
}

export function parseCartridgeHeader(rom: Uint8Array): CartridgeInfo {
  if (rom.length < MIN_ROM_SIZE || rom.length > MAX_ROM_SIZE) {
    throw new InvalidRomError('Not a Game Boy ROM')
  }

  const cgbFlag = rom[0x143] ?? 0
  const cgb: CgbSupport = cgbFlag === 0xc0 ? 'required' : cgbFlag === 0x80 ? 'supported' : 'none'

  // On CGB-aware carts the last title bytes hold the manufacturer code and flag.
  const titleEnd = cgb === 'none' ? 0x144 : 0x143
  let title = ''
  for (let i = 0x134; i < titleEnd; i++) {
    const byte = rom[i] ?? 0
    if (byte === 0) break
    if (byte < 0x20 || byte > 0x7e) break
    title += String.fromCharCode(byte)
  }

  const cartridgeType = rom[0x147] ?? 0
  return {
    title: title.trim(),
    cgb,
    cartridgeType,
    hasBattery: BATTERY_TYPES.has(cartridgeType),
    sensor:
      cartridgeType === CARTRIDGE_MBC7
        ? 'accelerometer'
        : cartridgeType === CARTRIDGE_POCKET_CAMERA
          ? 'camera'
          : null,
    rumble: RUMBLE_TYPES.has(cartridgeType),
  }
}

/** Hex-encoded SHA-256 digest; used as a content address for ROMs. */
export async function sha256Hex(data: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
