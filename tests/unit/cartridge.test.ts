import { describe, expect, it } from 'vitest'

import { parseCartridgeHeader, sha256Hex } from '../../src/emulator/cartridge.ts'
import { makeTestRom, TEST_ROM_TITLE } from '../fixtures/testRom.ts'

describe('parseCartridgeHeader', () => {
  it('reads title, CGB support and battery', () => {
    expect(parseCartridgeHeader(makeTestRom())).toEqual({
      title: TEST_ROM_TITLE,
      cgb: 'none',
      cartridgeType: 0x03,
      hasBattery: true,
      sensor: null,
      rumble: false,
    })
  })

  it('detects rumble cartridges', () => {
    const rom = makeTestRom()
    for (const [type, hasBattery] of [
      [0x1c, false],
      [0x1d, false],
      [0x1e, true],
    ] as const) {
      rom[0x147] = type
      expect(parseCartridgeHeader(rom)).toMatchObject({ rumble: true, hasBattery })
    }
    rom[0x147] = 0x1b // MBC5 + RAM + BATTERY
    expect(parseCartridgeHeader(rom)).toMatchObject({ rumble: false })
  })

  it('detects sensor cartridges', () => {
    const rom = makeTestRom()
    rom[0x147] = 0x22
    expect(parseCartridgeHeader(rom)).toMatchObject({ sensor: 'accelerometer', hasBattery: true })
    rom[0x147] = 0xfc
    expect(parseCartridgeHeader(rom)).toMatchObject({ sensor: 'camera', hasBattery: true })
  })

  it('stops CGB titles before the CGB flag', () => {
    const rom = makeTestRom()
    rom.set(new TextEncoder().encode('ABCDEFGHIJKLMNO'), 0x134)
    rom[0x143] = 0x80
    expect(parseCartridgeHeader(rom)).toMatchObject({ title: 'ABCDEFGHIJKLMNO', cgb: 'supported' })
    rom[0x143] = 0xc0
    expect(parseCartridgeHeader(rom).cgb).toBe('required')
  })

  it('detects carts without a battery', () => {
    const rom = makeTestRom()
    rom[0x147] = 0x01
    expect(parseCartridgeHeader(rom).hasBattery).toBe(false)
  })

  it('rejects data too small to be a ROM', () => {
    expect(() => parseCartridgeHeader(new Uint8Array(0x100))).toThrow()
  })
})

describe('sha256Hex', () => {
  it('hashes bytes', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })
})
