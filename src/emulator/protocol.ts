import type { CoreId, DmgPalette, PrintedStrip } from './types.ts'

/**
 * Message protocol between the main thread (EmulatorHost) and the emulator
 * worker. Shared by both sides; must stay free of DOM-only types.
 */

export interface InitParams {
  canvas: OffscreenCanvas
  /** Port connected to the audio worklet, or null when audio is unavailable. */
  audioPort: MessagePort | null
  sampleRate: number
  /** A core to download and compile in the background. */
  preloadCore?: CoreId | undefined
}

export interface LoadParams {
  /** The core to run the game on (loaded on first use). */
  core: CoreId
  rom: Uint8Array<ArrayBuffer>
  saveRam?: Uint8Array<ArrayBuffer> | undefined
  state?: Uint8Array<ArrayBuffer> | undefined
}

export interface Snapshot {
  coreId: CoreId
  state: Uint8Array<ArrayBuffer>
  /** PNG of the current screen. */
  screenshot: Blob
}

/** Request/response methods exposed by the worker. */
export interface WorkerMethods {
  init(params: InitParams): Promise<void>
  /** Loads a ROM, then optional battery RAM and save state. Does not start running. */
  load(params: LoadParams): Promise<{ coreId: CoreId; saveRamSize: number }>
  /** Power-cycles the loaded ROM, then loads optional battery RAM. */
  reset(params: { saveRam?: Uint8Array<ArrayBuffer> | undefined }): void
  run(): void
  /** Stops running. Pending battery RAM changes are flushed as an event first. */
  stop(): void
  snapshot(): Promise<Snapshot>
  readSaveRam(): Uint8Array<ArrayBuffer>
  /** Draws an image (e.g. a saved screenshot) to the screen; null clears it. */
  showImage(params: { image: Blob | null }): Promise<void>
  unload(): void
}

export type MethodName = keyof WorkerMethods

/** Fire-and-forget messages (no response), for high-frequency input. */
export interface WorkerNotifications {
  setButtons: { mask: number }
  /** See EmulatorCore.setAccelerometer. */
  setAccelerometer: { x: number; y: number }
  /** See EmulatorCore.setCameraImage. */
  setCameraImage: { pixels: Uint8Array<ArrayBuffer> | null }
  /** See EmulatorCore.setFrameBlending; applies to cores loaded later too. */
  setFrameBlending: { enabled: boolean }
  /** See EmulatorCore.setPalette; applies to cores loaded later too. */
  setPalette: { colors: DmgPalette }
}

export type WorkerEvent =
  | { type: 'saveRam'; data: Uint8Array<ArrayBuffer> }
  | { type: 'crash'; message: string }
  | { type: 'print'; strip: PrintedStrip }
  /** The rumble motor's strength changed (see EmulatorCore.rumble). */
  | { type: 'rumble'; strength: number }

export type ToWorker =
  | {
      kind: 'call'
      id: number
      method: MethodName
      params: Parameters<WorkerMethods[MethodName]>[0]
    }
  | {
      [K in keyof WorkerNotifications]: {
        kind: 'notify'
        method: K
        params: WorkerNotifications[K]
      }
    }[keyof WorkerNotifications]

export type FromWorker =
  | { kind: 'result'; id: number; result: unknown }
  | { kind: 'error'; id: number; message: string }
  | { kind: 'event'; event: WorkerEvent }
