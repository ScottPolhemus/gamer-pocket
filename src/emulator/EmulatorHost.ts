import { AudioOutput } from './audio/AudioOutput.ts'
import type {
  FromWorker,
  LoadParams,
  MethodName,
  Snapshot,
  ToWorker,
  WorkerEvent,
  WorkerMethods,
} from './protocol.ts'
import {
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  type CoreId,
  type DmgPalette,
  type PrintedStrip,
} from './types.ts'

type Result<M extends MethodName> = Awaited<ReturnType<WorkerMethods[M]>>

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

export interface EmulatorHostEvents {
  /** Battery RAM changed (debounced) or was flushed on stop/unload. */
  onSaveRam?: (data: Uint8Array<ArrayBuffer>) => void
  /** The emulated game crashed; the loop has stopped. */
  onCrash?: (message: string) => void
  /** The Game Boy Printer printed a strip. */
  onPrint?: (strip: PrintedStrip) => void
  /**
   * A rumble cartridge's motor changed strength (0 to 1). It drops to 0
   * whenever the game stops running.
   */
  onRumble?: (strength: number) => void
}

/**
 * Main-thread handle to the emulator worker. Owns the screen canvas (its
 * rendering is transferred to the worker) and the audio output.
 *
 * Framework-agnostic: React is not required to drive it.
 */
export class EmulatorHost {
  /** The screen. Insert it into the document wherever it should appear. */
  readonly canvas: HTMLCanvasElement

  private readonly worker: Worker
  private readonly audio: AudioOutput | null
  private readonly pending = new Map<number, Pending>()
  private nextId = 1
  private buttons = 0
  private events: EmulatorHostEvents = {}

  /**
   * Starts the emulator worker. |preloadCore| is downloaded and compiled in
   * the background, so the first game starts without waiting for it.
   */
  static async create({ preloadCore }: { preloadCore?: CoreId } = {}): Promise<EmulatorHost> {
    const audio = await AudioOutput.create()
    const host = new EmulatorHost(audio)
    const offscreen = host.canvas.transferControlToOffscreen()
    const transfer: Transferable[] = [offscreen]
    if (audio) transfer.push(audio.workerPort)
    await host.call(
      'init',
      {
        canvas: offscreen,
        audioPort: audio?.workerPort ?? null,
        sampleRate: audio?.sampleRate ?? 48000,
        preloadCore,
      },
      transfer,
    )
    return host
  }

  private constructor(audio: AudioOutput | null) {
    this.audio = audio
    this.canvas = document.createElement('canvas')
    this.canvas.width = SCREEN_WIDTH
    this.canvas.height = SCREEN_HEIGHT

    this.worker = new Worker(new URL('./worker/emulator.worker.ts', import.meta.url), {
      type: 'module',
      name: 'emulator',
    })
    this.worker.onmessage = (event: MessageEvent<FromWorker>) => {
      this.handleMessage(event.data)
    }
    this.worker.onerror = (event) => {
      const error = new Error(event.message || 'Emulator worker failed')
      for (const { reject } of this.pending.values()) reject(error)
      this.pending.clear()
    }
  }

  setEventHandlers(events: EmulatorHostEvents): void {
    this.events = events
  }

  load(params: LoadParams): Promise<Result<'load'>> {
    // Copies are transferred so callers keep their buffers.
    const rom = params.rom.slice()
    const saveRam = params.saveRam?.slice()
    const state = params.state?.slice()
    const transfer: Transferable[] = [rom.buffer]
    if (saveRam) transfer.push(saveRam.buffer)
    if (state) transfer.push(state.buffer)
    return this.call('load', { core: params.core, rom, saveRam, state }, transfer)
  }

  reset(saveRam?: Uint8Array<ArrayBuffer>): Promise<void> {
    const copy = saveRam?.slice()
    return this.call('reset', { saveRam: copy }, copy ? [copy.buffer] : [])
  }

  async run(): Promise<void> {
    this.audio?.setRunning(true)
    await this.call('run', undefined)
  }

  async stop(): Promise<void> {
    this.audio?.setRunning(false)
    await this.call('stop', undefined)
  }

  snapshot(): Promise<Snapshot> {
    return this.call('snapshot', undefined)
  }

  readSaveRam(): Promise<Uint8Array<ArrayBuffer>> {
    return this.call('readSaveRam', undefined)
  }

  showImage(image: Blob | null): Promise<void> {
    return this.call('showImage', { image })
  }

  async unload(): Promise<void> {
    this.audio?.setRunning(false)
    await this.call('unload', undefined)
  }

  setButtons(mask: number): void {
    if (mask === this.buttons) return
    this.buttons = mask
    this.post({ kind: 'notify', method: 'setButtons', params: { mask } })
  }

  /** See EmulatorCore.setAccelerometer. */
  setAccelerometer(x: number, y: number): void {
    this.post({ kind: 'notify', method: 'setAccelerometer', params: { x, y } })
  }

  /** See EmulatorCore.setCameraImage. The buffer is transferred. */
  setCameraImage(pixels: Uint8Array<ArrayBuffer> | null): void {
    this.post(
      { kind: 'notify', method: 'setCameraImage', params: { pixels } },
      pixels ? [pixels.buffer] : [],
    )
  }

  /** See EmulatorCore.setFrameBlending. */
  setFrameBlending(enabled: boolean): void {
    this.post({ kind: 'notify', method: 'setFrameBlending', params: { enabled } })
  }

  /** See EmulatorCore.setPalette. */
  setPalette(colors: DmgPalette): void {
    this.post({ kind: 'notify', method: 'setPalette', params: { colors } })
  }

  setVolume(volume: number): void {
    this.audio?.setVolume(volume)
  }

  dispose(): void {
    this.worker.terminate()
  }

  private call<M extends MethodName>(
    method: M,
    params: Parameters<WorkerMethods[M]>[0],
    transfer: Transferable[] = [],
  ): Promise<Result<M>> {
    const id = this.nextId++
    return new Promise<Result<M>>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
      this.post({ kind: 'call', id, method, params }, transfer)
    })
  }

  private post(message: ToWorker, transfer: Transferable[] = []): void {
    this.worker.postMessage(message, transfer)
  }

  private handleMessage(message: FromWorker): void {
    if (message.kind === 'event') {
      this.handleEvent(message.event)
      return
    }
    const pending = this.pending.get(message.id)
    if (!pending) return
    this.pending.delete(message.id)
    if (message.kind === 'result') pending.resolve(message.result)
    else pending.reject(new Error(message.message))
  }

  private handleEvent(event: WorkerEvent): void {
    switch (event.type) {
      case 'saveRam':
        this.events.onSaveRam?.(event.data)
        break
      case 'crash':
        this.audio?.setRunning(false)
        this.events.onCrash?.(event.message)
        break
      case 'print':
        this.events.onPrint?.(event.strip)
        break
      case 'rumble':
        this.events.onRumble?.(event.strength)
        break
    }
  }
}
