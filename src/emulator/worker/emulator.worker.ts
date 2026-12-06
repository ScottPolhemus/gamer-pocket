/// <reference lib="webworker" />
/**
 * Emulator worker: owns the emulator core, runs the frame loop, renders to an
 * OffscreenCanvas and streams audio straight to the audio worklet, so that
 * main-thread work (React, input handling) never stalls emulation.
 */
import type { CoreId, DmgPalette, EmulatorCore } from '../types.ts'
import { SCREEN_HEIGHT, SCREEN_WIDTH } from '../types.ts'
import type { FromWorker, ToWorker, WorkerEvent, WorkerMethods } from '../protocol.ts'
import type { AudioStreamMessage } from '../audio/protocol.ts'
import { createCore } from './cores.ts'
import { FramePacer } from './FramePacer.ts'

declare const self: DedicatedWorkerGlobalScope

/**
 * Battery RAM is reported once the game has stopped writing to it for
 * SAVE_RAM_QUIET_MS, or at least every SAVE_RAM_MAX_WAIT_MS for games that
 * write to it continuously.
 */
const SAVE_RAM_QUIET_MS = 250
const SAVE_RAM_MAX_WAIT_MS = 2000
/** Rumble strengths are reported in steps of 1/RUMBLE_STEPS, rounded up. */
const RUMBLE_STEPS = 8

/** The core with a game loaded (or last used). */
let core: EmulatorCore | null = null
/** Cores created so far, by id; each is reused for later games. */
const cores = new Map<CoreId, Promise<EmulatorCore>>()
let sampleRate = 48000
let ctx: OffscreenCanvasRenderingContext2D | null = null
let audioPort: MessagePort | null = null
let frameBlending = false
/** The colours of original Game Boy games; null for each core's own grey. */
let palette: DmgPalette | null = null

let running = false
const pacer = new FramePacer()
let frameHandle: number | null = null
/** When battery RAM was first and most recently written since the last flush. */
let saveRamFirstWrite: number | null = null
let saveRamLastWrite = 0
/** The rumble strength last reported. */
let rumble = 0

/**
 * Calls back with the display's frame time where the worker can see it, so
 * that emulation is paced by the display (see FramePacer) rather than by
 * when the callback happened to run.
 */
const scheduleFrame: (cb: (time?: number) => void) => number =
  typeof self.requestAnimationFrame === 'function'
    ? (cb) => self.requestAnimationFrame(cb)
    : (cb) => self.setTimeout(cb, 1000 / 60)
const cancelFrame: (handle: number) => void =
  typeof self.cancelAnimationFrame === 'function'
    ? (handle) => {
        self.cancelAnimationFrame(handle)
      }
    : (handle) => {
        self.clearTimeout(handle)
      }

function emit(event: WorkerEvent, transfer: Transferable[] = []): void {
  self.postMessage({ kind: 'event', event } satisfies FromWorker, transfer)
}

function getCore(id: CoreId): Promise<EmulatorCore> {
  let pending = cores.get(id)
  if (!pending) {
    pending = createCore(id, { sampleRate })
    // Allow a retry if the module failed to load (e.g. offline).
    pending.catch(() => cores.delete(id))
    cores.set(id, pending)
  }
  return pending
}

function requireCore(): EmulatorCore {
  if (!core) throw new Error('Emulator not initialized')
  return core
}

function draw(): void {
  if (!ctx || !core?.loaded) return
  ctx.putImageData(new ImageData(core.frameBuffer(), SCREEN_WIDTH, SCREEN_HEIGHT), 0, 0)
}

function reportRumble(strength: number): void {
  const step = Math.ceil(Math.min(Math.max(strength, 0), 1) * RUMBLE_STEPS) / RUMBLE_STEPS
  if (step === rumble) return
  rumble = step
  emit({ type: 'rumble', strength: step })
}

function flushSaveRam(): void {
  if (saveRamFirstWrite === null || !core?.loaded) return
  saveRamFirstWrite = null
  const data = core.readSaveRam()
  emit({ type: 'saveRam', data }, [data.buffer])
}

function tick(time?: number): void {
  frameHandle = null
  if (!running || !core) return
  const now = time ?? performance.now()
  const seconds = pacer.next(now)

  try {
    if (core.advance(seconds) > 0) draw()
  } catch (error) {
    stopLoop()
    emit({ type: 'crash', message: error instanceof Error ? error.message : String(error) })
    return
  }

  const samples = core.takeAudio()
  if (samples.length) sendAudio(samples)

  for (const strip of core.takePrints()) emit({ type: 'print', strip }, [strip.pixels.buffer])
  reportRumble(core.rumble())

  if (core.consumeSaveRamDirty()) {
    saveRamFirstWrite ??= now
    saveRamLastWrite = now
  }
  if (
    saveRamFirstWrite !== null &&
    (now - saveRamLastWrite >= SAVE_RAM_QUIET_MS || now - saveRamFirstWrite >= SAVE_RAM_MAX_WAIT_MS)
  ) {
    flushSaveRam()
  }

  frameHandle = scheduleFrame(tick)
}

function sendAudio(message: AudioStreamMessage): void {
  audioPort?.postMessage(message, typeof message === 'string' ? [] : [message.buffer])
}

function stopLoop(): void {
  // What's buffered would otherwise play when emulation resumes.
  if (running) sendAudio('clear')
  running = false
  if (frameHandle !== null) cancelFrame(frameHandle)
  frameHandle = null
  // The motor stops with the game (paused, hidden, crashed or closed).
  reportRumble(0)
}

const methods: WorkerMethods = {
  init({ canvas, audioPort: port, sampleRate: rate, preloadCore }) {
    canvas.width = SCREEN_WIDTH
    canvas.height = SCREEN_HEIGHT
    ctx = canvas.getContext('2d', { alpha: true })
    audioPort = port
    sampleRate = rate
    // Failures surface (and are retried) when a game is loaded.
    if (preloadCore) getCore(preloadCore).catch(() => undefined)
    return Promise.resolve()
  },

  async load({ core: id, rom, saveRam, state }) {
    stopLoop()
    const emulator = await getCore(id)
    if (core !== emulator) {
      flushSaveRam()
      core?.unload()
      core = emulator
    }
    saveRamFirstWrite = null
    emulator.setFrameBlending(frameBlending)
    if (palette) emulator.setPalette(palette)
    emulator.loadRom(rom)
    if (saveRam) emulator.writeSaveRam(saveRam)
    if (state) emulator.loadState(state)
    emulator.consumeSaveRamDirty()
    return { coreId: emulator.id, saveRamSize: emulator.saveRamSize }
  },

  reset({ saveRam }) {
    const emulator = requireCore()
    saveRamFirstWrite = null
    emulator.reset()
    if (saveRam) emulator.writeSaveRam(saveRam)
    emulator.consumeSaveRamDirty()
  },

  run() {
    if (running) return
    requireCore()
    running = true
    pacer.restart()
    frameHandle = scheduleFrame(tick)
  },

  stop() {
    stopLoop()
    flushSaveRam()
  },

  async snapshot() {
    const emulator = requireCore()
    const state = emulator.saveState()
    if (!ctx) throw new Error('Emulator not initialized')
    draw()
    const screenshot = await ctx.canvas.convertToBlob({ type: 'image/png' })
    return { coreId: emulator.id, state, screenshot }
  },

  readSaveRam() {
    return requireCore().readSaveRam()
  },

  async showImage({ image }) {
    if (!ctx) return
    ctx.clearRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
    if (image) {
      const bitmap = await createImageBitmap(image)
      ctx.drawImage(bitmap, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
      bitmap.close()
    }
  },

  unload() {
    stopLoop()
    flushSaveRam()
    core?.unload()
    ctx?.clearRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
  },
}

/** Buffers in results are transferred rather than copied. */
function transferables(result: unknown): Transferable[] {
  if (result instanceof Uint8Array) return [result.buffer]
  if (result && typeof result === 'object' && 'state' in result) {
    if (result.state instanceof Uint8Array) return [result.state.buffer]
  }
  return []
}

// Calls are processed strictly in order.
let queue: Promise<unknown> = Promise.resolve()

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data
  if (message.kind === 'notify') {
    switch (message.method) {
      case 'setButtons':
        core?.setButtons(message.params.mask)
        break
      case 'setAccelerometer':
        core?.setAccelerometer(message.params.x, message.params.y)
        break
      case 'setCameraImage':
        if (core?.loaded) core.setCameraImage(message.params.pixels)
        break
      case 'setFrameBlending':
        frameBlending = message.params.enabled
        core?.setFrameBlending(frameBlending)
        break
      case 'setPalette':
        palette = message.params.colors
        core?.setPalette(palette)
        break
    }
    return
  }

  const { id, method, params } = message
  queue = queue.then(async () => {
    try {
      const result: unknown = await methods[method](params as never)
      self.postMessage({ kind: 'result', id, result } satisfies FromWorker, transferables(result))
    } catch (error) {
      self.postMessage({
        kind: 'error',
        id,
        message: error instanceof Error ? error.message : String(error),
      } satisfies FromWorker)
    }
  })
}
