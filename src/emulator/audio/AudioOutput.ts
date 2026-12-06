import workletUrl from './gb-audio.worklet.ts?worker&url'
import type { GbAudioMessage } from './protocol.ts'

const PROCESSOR_NAME = 'gb-audio'
const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const

/**
 * Web Audio output for the emulator. Samples flow from the emulator worker
 * directly to the audio worklet over `workerPort`, bypassing the main thread.
 * No SharedArrayBuffer is used, so the page needs no cross-origin isolation
 * headers and can be embedded in third-party iframes.
 */
export class AudioOutput {
  readonly sampleRate: number
  /** Transfer to the emulator worker. */
  readonly workerPort: MessagePort

  private readonly context: AudioContext
  private readonly gain: GainNode
  private wantRunning = false

  static async create(): Promise<AudioOutput | null> {
    if (typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') {
      return null
    }
    try {
      const context = new AudioContext({ latencyHint: 'interactive' })
      await context.audioWorklet.addModule(workletUrl)
      return new AudioOutput(context)
    } catch (error) {
      console.warn('Audio unavailable', error)
      return null
    }
  }

  private constructor(context: AudioContext) {
    this.context = context
    this.sampleRate = context.sampleRate

    const node = new AudioWorkletNode(context, PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    this.gain = new GainNode(context, { gain: 0 })
    node.connect(this.gain).connect(context.destination)

    const channel = new MessageChannel()
    const message: GbAudioMessage = { port: channel.port1 }
    node.port.postMessage(message, [channel.port1])
    this.workerPort = channel.port2

    // Browsers only allow audio to start in response to a user gesture. Once
    // resumed inside a gesture, later programmatic resume() calls work.
    const unlock = () => {
      void this.context.resume().then(() => {
        if (!this.wantRunning) return this.context.suspend()
      })
      for (const type of UNLOCK_EVENTS) window.removeEventListener(type, unlock, true)
    }
    for (const type of UNLOCK_EVENTS) window.addEventListener(type, unlock, true)
  }

  setVolume(volume: number): void {
    const { gain } = this.gain
    const now = this.context.currentTime
    gain.cancelScheduledValues(now)
    if (this.context.state === 'running') {
      // Fade briefly to avoid a click.
      gain.setTargetAtTime(volume, now, 0.015)
    } else {
      // The clock is frozen while suspended (e.g. paused), so a fade would only
      // play out after resuming, letting a burst of sound through. Jump instead.
      gain.setValueAtTime(volume, now)
    }
  }

  /** Starts or stops the audio clock (stopping saves power while paused). */
  setRunning(running: boolean): void {
    this.wantRunning = running
    if (running) {
      void this.context.resume().catch(() => undefined)
    } else {
      void this.context.suspend().catch(() => undefined)
    }
  }
}
