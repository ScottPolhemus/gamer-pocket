import { parseCartridgeHeader } from '../cartridge.ts'
import { SCREEN_HEIGHT, SCREEN_WIDTH, type EmulatorCore } from '../types.ts'

/** Exports of binjgb.wasm, built from native/gamer_pocket.c. */
interface BinjgbExports {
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
}

const CPU_TICKS_PER_SECOND = 4194304
const EVENT_NEW_FRAME = 0x1
const EVENT_INVALID_OPCODE = 0x10
/** Audio frames the core may buffer between drains. */
const AUDIO_FRAMES = 2048
const ROM_SIZE_ALIGNMENT = 32 * 1024
const FRAME_BYTES = SCREEN_WIDTH * SCREEN_HEIGHT * 4

/**
 * The binjgb core (https://github.com/binji/binjgb), compiled to a standalone
 * WebAssembly module with no imports. One ROM per instance.
 */
export class BinjgbCore implements EmulatorCore {
  readonly id = 'binjgb'
  readonly sampleRate: number

  private readonly wasm: BinjgbExports
  private rom: Uint8Array | null = null
  private hasBattery = false
  private targetTicks = 0
  private audio = new Float32Array(0)
  private audioLength = 0

  static async create(
    source: WebAssembly.Module | BufferSource,
    options: { sampleRate: number },
  ): Promise<BinjgbCore> {
    const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source)
    const instance = await WebAssembly.instantiate(module, {})
    return new BinjgbCore(instance.exports as unknown as BinjgbExports, options.sampleRate)
  }

  private constructor(wasm: BinjgbExports, sampleRate: number) {
    this.wasm = wasm
    this.sampleRate = sampleRate
  }

  get loaded(): boolean {
    return this.rom !== null
  }

  loadRom(rom: Uint8Array): void {
    const { hasBattery } = parseCartridgeHeader(rom)
    // binjgb requires a multiple of 32 KiB; pad short homebrew images.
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
    this.targetTicks = 0
    this.audioLength = 0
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
    // Keep fractional ticks across calls so long-run speed is exact.
    this.targetTicks =
      Math.max(this.targetTicks, wasm.gp_get_ticks()) + seconds * CPU_TICKS_PER_SECOND
    const target = Math.floor(this.targetTicks)

    let frames = 0
    while (wasm.gp_get_ticks() < target) {
      const event = wasm.gp_run_until(target)
      this.collectAudio()
      if (event & EVENT_NEW_FRAME) frames++
      if (event & EVENT_INVALID_OPCODE) {
        throw new Error('The game crashed (invalid opcode)')
      }
    }
    return frames
  }

  frameBuffer(): Uint8ClampedArray<ArrayBuffer> {
    this.requireRom()
    return new Uint8ClampedArray(this.wasm.memory.buffer, this.wasm.gp_frame_buffer(), FRAME_BYTES)
  }

  takeAudio(): Float32Array<ArrayBuffer> {
    const samples = this.audio.slice(0, this.audioLength)
    this.audioLength = 0
    return samples
  }

  setButtons(mask: number): void {
    this.wasm.gp_set_buttons(mask)
  }

  get saveRamSize(): number {
    return this.rom && this.hasBattery ? this.wasm.gp_ext_ram_size() : 0
  }

  readSaveRam(): Uint8Array<ArrayBuffer> {
    const size = this.saveRamSize
    if (!size) return new Uint8Array(0)
    return this.withBuffer(size, (ptr) => {
      this.check(this.wasm.gp_ext_ram_write(ptr, size), 'Failed to read save data')
      return this.bytes(ptr, size).slice()
    })
  }

  writeSaveRam(data: Uint8Array): void {
    const size = this.saveRamSize
    if (!size) return
    // Saves from other emulators may carry trailing RTC data or be short.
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
    this.targetTicks = 0
    this.audioLength = 0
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
