/**
 * Generates a tiny Game Boy test ROM (DMG; MBC1 + RAM + BATTERY by default,
 * optionally MBC3 + TIMER + RAM + BATTERY for real-time clock tests).
 *
 * Battery RAM layout: [0] last pressed action buttons, [1] loop counter,
 * [2] 0xA5 once initialised.
 *
 * On boot it starts a steady 512 Hz square wave on channel 1 (so audio output
 * can be tested) and initialises battery RAM if it has never been. Then,
 * forever:
 *   - reads the action buttons (A=1, B=2, Select=4, Start=8) as a mask,
 *   - if any are pressed, stores the mask in battery RAM [0],
 *   - shows battery RAM [0] as the background palette (BGP), so the blank
 *     screen is white until a button is pressed, then stays light gray (A),
 *     dark gray (B) or black (A+B). The colour therefore reflects the saved
 *     game: it survives restarts, save imports and save states.
 *   - increments battery RAM [1] (a game that writes its save constantly).
 *
 * Written from scratch for tests; dedicated to the public domain.
 */
export const TEST_ROM_TITLE = 'GPTEST'

const ROM_SIZE = 32 * 1024

// prettier-ignore
const PROGRAM = [
  0x3e, 0x80, 0xe0, 0x26, // ld a, $80 / ldh ($26), a  ; NR52: sound on
  0x3e, 0x77, 0xe0, 0x24, // ld a, $77 / ldh ($24), a  ; NR50: full volume
  0x3e, 0xff, 0xe0, 0x25, // ld a, $ff / ldh ($25), a  ; NR51: all channels L+R
  0x3e, 0x80, 0xe0, 0x11, // ld a, $80 / ldh ($11), a  ; NR11: 50% duty
  0x3e, 0xf0, 0xe0, 0x12, // ld a, $f0 / ldh ($12), a  ; NR12: volume 15
  0x3e, 0x00, 0xe0, 0x13, // ld a, $00 / ldh ($13), a  ; NR13: period low
  0x3e, 0x87, 0xe0, 0x14, // ld a, $87 / ldh ($14), a  ; NR14: trigger, period $700
  // (Addresses below are before the 28 bytes above; jumps are relative.)
  0x3e, 0x0a,       // 0150 ld a, $0a
  0xea, 0x00, 0x00, // 0152 ld ($0000), a   ; enable cartridge RAM
  0xfa, 0x02, 0xa0, // 0155 ld a, ($a002)
  0xfe, 0xa5,       // 0158 cp $a5
  0x28, 0x09,       // 015a jr z, loop      ; already initialised
  0x3e, 0xa5,       // 015c ld a, $a5
  0xea, 0x02, 0xa0, // 015e ld ($a002), a
  0xaf,             // 0161 xor a
  0xea, 0x00, 0xa0, // 0162 ld ($a000), a
  // loop:
  0x3e, 0x10,       // 0165 ld a, $10       ; select action buttons
  0xe0, 0x00,       // 0167 ldh ($00), a
  0xf0, 0x00,       // 0169 ldh a, ($00)
  0xf0, 0x00,       // 016b ldh a, ($00)    ; read twice to settle
  0x2f,             // 016d cpl
  0xe6, 0x0f,       // 016e and $0f
  0x28, 0x03,       // 0170 jr z, show      ; nothing pressed
  0xea, 0x00, 0xa0, // 0172 ld ($a000), a   ; latch last pressed
  // show:
  0xfa, 0x00, 0xa0, // 0175 ld a, ($a000)
  0xe0, 0x47,       // 0178 ldh ($47), a    ; BGP
  0xfa, 0x01, 0xa0, // 017a ld a, ($a001)
  0x3c,             // 017d inc a
  0xea, 0x01, 0xa0, // 017e ld ($a001), a   ; counter++
  0x18, 0xe2,       // 0181 jr loop
]

export const CARTRIDGE_MBC1_RAM_BATTERY = 0x03
export const CARTRIDGE_MBC3_TIMER_RAM_BATTERY = 0x10

export function makeTestRom(cartridgeType = CARTRIDGE_MBC1_RAM_BATTERY): Uint8Array<ArrayBuffer> {
  return makeRom(PROGRAM, cartridgeType)
}

export const CARTRIDGE_MBC7 = 0x22

// prettier-ignore
const TILT_PROGRAM = [
  0x3e, 0x0a, 0xea, 0x00, 0x00, // 0150 ld a, $0a / ld ($0000), a  ; enable RAM
  0x3e, 0x40, 0xea, 0x00, 0x40, // 0155 ld a, $40 / ld ($4000), a  ; and the sensor
  // loop:
  0x3e, 0x55, 0xea, 0x00, 0xa0, // 015a ld a, $55 / ld ($a000), a  ; latch the
  0x3e, 0xaa, 0xea, 0x10, 0xa0, // 015f ld a, $aa / ld ($a010), a  ; accelerometer
  0xfa, 0x20, 0xa0,             // 0164 ld a, ($a020)              ; X, low byte
  0xcb, 0x37,                   // 0167 swap a
  0xe6, 0x03,                   // 0169 and $03
  0xe0, 0x47,                   // 016b ldh ($47), a               ; BGP
  0x18, 0xeb,                   // 016d jr loop
]

/**
 * An MBC7 ROM that shows the accelerometer's X reading as the screen
 * colour: bits 4-5 of the latched value $81D0 + $70 * x, so white when
 * tilted right (x = 1), light gray when level and dark gray when tilted left
 * (x = -1).
 */
export function makeTiltTestRom(): Uint8Array<ArrayBuffer> {
  return makeRom(TILT_PROGRAM, CARTRIDGE_MBC7, 0x00)
}

function makeRom(
  program: readonly number[],
  cartridgeType: number,
  ramSize = 0x02,
): Uint8Array<ArrayBuffer> {
  const rom = new Uint8Array(ROM_SIZE)

  // Entry point: nop; jp $0150
  rom.set([0x00, 0xc3, 0x50, 0x01], 0x100)

  // Title
  for (let i = 0; i < TEST_ROM_TITLE.length; i++) {
    rom[0x134 + i] = TEST_ROM_TITLE.charCodeAt(i)
  }
  rom[0x143] = 0x00 // DMG only
  rom[0x147] = cartridgeType
  rom[0x148] = 0x00 // 32 KiB ROM
  rom[0x149] = ramSize // 0x02: 8 KiB

  // Header checksum
  let checksum = 0
  for (let i = 0x134; i <= 0x14c; i++) {
    checksum = (checksum - (rom[i] ?? 0) - 1) & 0xff
  }
  rom[0x14d] = checksum

  rom.set(program, 0x150)
  return rom
}
