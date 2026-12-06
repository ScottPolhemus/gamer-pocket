import { parseCartridgeHeader } from '../cartridge.ts'
import {
  CAMERA_HEIGHT,
  CAMERA_WIDTH,
  DMG_PALETTE_LENGTH,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  type CoreId,
  type DmgPalette,
  type EmulatorCore,
  type PrintedStrip,
} from '../types.ts'

/**
 * The C API shared by the core modules: sameboy.wasm
 * (native/sameboy_wrapper.c), binjgb.wasm (native/gamer_pocket.c) and
 * mgba.wasm (native/mgba_wrapper.c).
 */
interface CoreExports {
  memory: WebAssembly.Memory
  gp_malloc(size: number): number
  gp_free(ptr: number): void
  gp_new(rom: number, romSize: number, audioFrequency: number, audioFrames: number): number
  gp_delete(): void
  gp_get_ticks(): number
  gp_run_until(ticks: number): number
  gp_set_buttons(mask: number): void
  gp_frame_buffer(): number
  gp_audio_out(): number
  gp_audio_take(): number
  gp_ext_ram_was_updated(): number
  gp_ext_ram_size(): number
  gp_ext_ram_write(dst: number, size: number): number
  gp_ext_ram_read(src: number, size: number): number
  gp_state_size(): number
  gp_state_write(dst: number, size: number): number
  gp_state_read(src: number, size: number): number
  /** DMG_PALETTE_LENGTH 0xRRGGBB colours (see DmgPalette). */
  gp_set_palette(colors: number): void
  /** SameBoy and mGBA: the wall-clock time their real-time clocks follow. */
  gp_set_time?(unixSeconds: number): void
  /** SameBoy: accessories (see native/sameboy_wrapper.c). */
  gp_set_accelerometer?(x: number, y: number): void
  gp_camera_image?(): number
  gp_camera_enable?(enabled: number): void
  gp_print_take?(): number
  gp_print_image?(): number
  gp_print_margins?(): number
  /** SameBoy: frame blending (see native/sameboy_wrapper.c). 0 on success. */
  gp_set_frame_blending?(enabled: number): number
  /** SameBoy and mGBA: the rumble motor's strength over the last frame. */
  gp_rumble?(): number
}

export interface WasmCoreOptions {
  sampleRate: number
  /** Wall-clock time in milliseconds, for cartridge real-time clocks. */
  now?: () => number
}

const CPU_TICKS_PER_SECOND = 4194304
const EVENT_NEW_FRAME = 0x1
const EVENT_INVALID_OPCODE = 0x10
/** SameBoy: the Game Boy Printer printed (see native/sameboy_wrapper.c). */
const EVENT_PRINT = 0x100
/** Audio frames the core may buffer between drains. */
const AUDIO_FRAMES = 4096
const ROM_SIZE_ALIGNMENT = 32 * 1024
const FRAME_BYTES = SCREEN_WIDTH * SCREEN_HEIGHT * 4

/**
 * An emulator core compiled to a standalone WebAssembly module with no
 * imports, exposing the `gp_*` C API (see native/). One ROM per instance.
 *
 * - SameBoy (https://sameboy.github.io): highly accurate, with a wall-clock
 *   RTC.
 * - binjgb (https://github.com/binji/binjgb): small and fast.
 * - mGBA (https://mgba.io): more accurate than binjgb, with a wall-clock RTC.
 */
export class WasmCore implements EmulatorCore {
  readonly id: CoreId
  readonly sampleRate: number

  private readonly wasm: CoreExports
  private readonly now: () => number
  private rom: Uint8Array | null = null
  private hasBattery = false
  /**
   * Where emulation is due to reach, in CPU ticks: null to start from where
   * the core is. Kept across calls, fraction and any overshoot (the core
   * stops after the instruction that crosses the target) included, so that
   * long-run speed is exact.
   */
  private targetTicks: number | null = null
  /**
   * The last completed frame. The cores draw each scanline straight into
   * their frame buffer, so reading it mid-frame would show the top of the new
   * frame over the bottom of the last one (tearing).
   */
  private readonly frame = new Uint8ClampedArray(FRAME_BYTES)
  private audio = new Float32Array(0)
  private audioLength = 0
  private prints: PrintedStrip[] = []

  static async create(
    id: CoreId,
    source: WebAssembly.Module | BufferSource,
    options: WasmCoreOptions,
  ): Promise<WasmCore> {
    const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source)
    const instance = await WebAssembly.instantiate(module, {})
    return new WasmCore(id, instance.exports as unknown as CoreExports, options)
  }

  private constructor(id: CoreId, wasm: CoreExports, options: WasmCoreOptions) {
    this.id = id
    this.wasm = wasm
    this.sampleRate = options.sampleRate
    this.now = options.now ?? Date.now
  }

  get loaded(): boolean {
    return this.rom !== null
  }

  loadRom(rom: Uint8Array): void {
    const { hasBattery } = parseCartridgeHeader(rom)
    // binjgb requires a multiple of 32 KiB; pad short homebrew images.
    this.syncClock()
    const size = Math.ceil(rom.length / ROM_SIZE_ALIGNMENT) * ROM_SIZE_ALIGNMENT
    const padded = new Uint8Array(size).fill(0xff)
    padded.set(rom)

    // The core takes ownership of the ROM allocation (freed by gp_delete).
    const ptr = this.wasm.gp_malloc(size)
    if (!ptr) throw new Error('Out of memory')
    this.bytes(ptr, size).set(padded)
    if (this.wasm.gp_new(ptr, size, this.sampleRate, AUDIO_FRAMES) !== 0) {
      this.rom = null
      throw new Error('The emulator could not load this ROM')
    }

    this.rom = padded
    this.hasBattery = hasBattery
    this.captureFrame()
    this.targetTicks = null
    this.audioLength = 0
    this.prints = []
  }

  reset(): void {
    const rom = this.requireRom()
    this.loadRom(rom)
  }

  unload(): void {
    if (this.rom) this.wasm.gp_delete()
    this.rom = null
  }

  advance(seconds: number): number {
    this.requireRom()
    const { wasm } = this
    this.syncClock()
    this.targetTicks = (this.targetTicks ?? wasm.gp_get_ticks()) + seconds * CPU_TICKS_PER_SECOND
    const target = Math.floor(this.targetTicks)

    let frames = 0
    while (wasm.gp_get_ticks() < target) {
      const event = wasm.gp_run_until(target)
      this.collectAudio()
      if (event & EVENT_NEW_FRAME) {
        this.captureFrame()
        frames++
      }
      if (event & EVENT_PRINT) this.collectPrint()
      if (event & EVENT_INVALID_OPCODE) {
        throw new Error('The game crashed (invalid opcode)')
      }
    }
    return frames
  }

  frameBuffer(): Uint8ClampedArray<ArrayBuffer> {
    this.requireRom()
    return this.frame
  }

  takeAudio(): Float32Array<ArrayBuffer> {
    const samples = this.audio.slice(0, this.audioLength)
    this.audioLength = 0
    return samples
  }

  setButtons(mask: number): void {
    this.wasm.gp_set_buttons(mask)
  }

  setAccelerometer(x: number, y: number): void {
    this.wasm.gp_set_accelerometer?.(x, y)
  }

  rumble(): number {
    return this.rom && this.wasm.gp_rumble ? this.wasm.gp_rumble() : 0
  }

  setCameraImage(pixels: Uint8Array | null): void {
    const { wasm } = this
    if (!wasm.gp_camera_image || !wasm.gp_camera_enable) return
    if (pixels) {
      const size = CAMERA_WIDTH * CAMERA_HEIGHT
      if (pixels.length !== size) throw new Error('Camera images must be 128x112')
      this.bytes(wasm.gp_camera_image(), size).set(pixels)
    }
    wasm.gp_camera_enable(pixels ? 1 : 0)
  }

  get supportsFrameBlending(): boolean {
    return this.wasm.gp_set_frame_blending !== undefined
  }

  setFrameBlending(enabled: boolean): void {
    // Fails (staying off) only if out of memory.
    this.wasm.gp_set_frame_blending?.(enabled ? 1 : 0)
  }

  setPalette(colors: DmgPalette): void {
    if (colors.length !== DMG_PALETTE_LENGTH) {
      throw new Error(`A palette has ${String(DMG_PALETTE_LENGTH)} colours`)
    }
    const size = DMG_PALETTE_LENGTH * Uint32Array.BYTES_PER_ELEMENT
    this.withBuffer(size, (ptr) => {
      // Little-endian, as wasm is; malloc aligns to at least 4 bytes.
      new Uint32Array(this.wasm.memory.buffer, ptr, DMG_PALETTE_LENGTH).set(colors)
      this.wasm.gp_set_palette(ptr)
    })
  }

  get saveRamSize(): number {
    return this.rom && this.hasBattery ? this.wasm.gp_ext_ram_size() : 0
  }

  readSaveRam(): Uint8Array<ArrayBuffer> {
    this.syncClock()
    const size = this.saveRamSize
    if (!size) return new Uint8Array(0)
    return this.withBuffer(size, (ptr) => {
      this.check(this.wasm.gp_ext_ram_write(ptr, size), 'Failed to read save data')
      return this.bytes(ptr, size).slice()
    })
  }

  writeSaveRam(data: Uint8Array): void {
    const maxSize = this.saveRamSize
    if (!maxSize) return
    // Saves from other emulators may carry trailing RTC data or be short.
    // binjgb needs exactly its own size; mGBA and SameBoy read an RTC footer
    // if present and fill missing cartridge RAM themselves.
    const size = this.id === 'binjgb' ? maxSize : Math.min(data.length, maxSize)
    this.withBuffer(size, (ptr) => {
      const view = this.bytes(ptr, size)
      view.fill(0)
      view.set(data.subarray(0, size))
      this.check(this.wasm.gp_ext_ram_read(ptr, size), 'Failed to load save data')
    })
  }

  consumeSaveRamDirty(): boolean {
    return this.rom !== null && this.hasBattery && this.wasm.gp_ext_ram_was_updated() !== 0
  }

  saveState(): Uint8Array<ArrayBuffer> {
    this.requireRom()
    const size = this.wasm.gp_state_size()
    return this.withBuffer(size, (ptr) => {
      this.check(this.wasm.gp_state_write(ptr, size), 'Failed to save state')
      return this.bytes(ptr, size).slice()
    })
  }

  loadState(state: Uint8Array): void {
    this.requireRom()
    const size = this.wasm.gp_state_size()
    if (state.length !== size) throw new Error('Incompatible save state')
    this.withBuffer(size, (ptr) => {
      this.bytes(ptr, size).set(state)
      this.check(this.wasm.gp_state_read(ptr, size), 'Incompatible save state')
    })
    this.captureFrame()
    this.targetTicks = null
    this.audioLength = 0
  }

  private captureFrame(): void {
    this.frame.set(
      new Uint8ClampedArray(this.wasm.memory.buffer, this.wasm.gp_frame_buffer(), FRAME_BYTES),
    )
  }

  private syncClock(): void {
    this.wasm.gp_set_time?.(this.now() / 1000)
  }

  takePrints(): PrintedStrip[] {
    const prints = this.prints
    this.prints = []
    return prints
  }

  private collectPrint(): void {
    const { wasm } = this
    if (!wasm.gp_print_take || !wasm.gp_print_image || !wasm.gp_print_margins) return
    const height = wasm.gp_print_take()
    if (height < 0) return
    const margins = wasm.gp_print_margins()
    const size = height * SCREEN_WIDTH * 4
    const pixels = new Uint8ClampedArray(size)
    if (size) pixels.set(this.bytes(wasm.gp_print_image(), size))
    this.prints.push({ pixels, height, topMargin: margins >> 4, bottomMargin: margins & 0xf })
  }

  private collectAudio(): void {
    const frames = this.wasm.gp_audio_take()
    if (!frames) return
    const count = frames * 2
    const needed = this.audioLength + count
    if (needed > this.audio.length) {
      const grown = new Float32Array(Math.max(needed, this.audio.length * 2, 8192))
      grown.set(this.audio.subarray(0, this.audioLength))
      this.audio = grown
    }
    this.audio.set(
      new Float32Array(this.wasm.memory.buffer, this.wasm.gp_audio_out(), count),
      this.audioLength,
    )
    this.audioLength = needed
  }

  private bytes(ptr: number, size: number): Uint8Array<ArrayBuffer> {
    // Views must be recreated after any call that may grow wasm memory.
    return new Uint8Array(this.wasm.memory.buffer, ptr, size)
  }

  private withBuffer<T>(size: number, fn: (ptr: number) => T): T {
    const ptr = this.wasm.gp_malloc(size)
    if (!ptr) throw new Error('Out of memory')
    try {
      return fn(ptr)
    } finally {
      this.wasm.gp_free(ptr)
    }
  }

  private check(result: number, message: string): void {
    if (result !== 0) throw new Error(message)
  }

  private requireRom(): Uint8Array {
    if (!this.rom) throw new Error('No ROM loaded')
    return this.rom
  }
}
