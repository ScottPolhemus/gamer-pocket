/**
 * Audio worklet that plays interleaved stereo samples streamed from the
 * emulator worker through a MessagePort, via a ring buffer.
 *
 * The emulator runs on the display's clock, not the audio hardware's (and
 * up to 0.6% fast when locked to the display: see FramePacer), so the
 * buffer level would drift; latency is held near TARGET_SECONDS by playing
 * slightly fast or slow (at most MAX_SKEW, 17 cents). The emulator also
 * keeps producing while playback is stalled: while the audio context
 * starts, which on iOS can be long after it reports that it's running, or
 * while it's interrupted. Audio that piled up meanwhile is dropped when
 * playback resumes, rather than delaying all later sound. Playback
 * re-primes after an underrun to avoid crackling.
 */
import type { AudioStreamMessage, GbAudioMessage } from './protocol.ts'

const PROCESSOR_NAME = 'gb-audio'

const CAPACITY_SECONDS = 0.5
/** Buffered audio to accumulate before (re)starting playback. */
const PRIME_SECONDS = 0.04
/** The buffered audio (latency) aimed for. */
const TARGET_SECONDS = 0.05
/** Above this much buffered audio, skip ahead to TARGET_SECONDS. */
const MAX_LATENCY_SECONDS = 0.12
/** The most playback speed is adjusted by to hold TARGET_SECONDS. */
const MAX_SKEW = 0.01
/** Speed adjustment per unit of relative error in the buffer level. */
const SKEW_GAIN = 0.05
/** Smoothing of the buffer level per render quantum (~3 ms): ~0.3 s. */
const LEVEL_SMOOTHING = 0.01

class GbAudioProcessor extends AudioWorkletProcessor {
  private readonly ring = new Float32Array(Math.ceil(sampleRate * CAPACITY_SECONDS) * 2)
  private readonly frames = this.ring.length / 2
  private readonly target = sampleRate * TARGET_SECONDS
  private readIndex = 0 // in frames
  /** Position between readIndex and the next frame, from 0 to 1. */
  private fraction = 0
  private available = 0 // in frames
  /** Smoothed `available`. */
  private level = this.target
  private primed = false
  /** Frames received since the last render quantum, and when that was. */
  private received = 0
  private lastRender = 0

  constructor() {
    super()
    this.port.onmessage = (event: MessageEvent<GbAudioMessage>) => {
      event.data.port.onmessage = (e: MessageEvent<AudioStreamMessage>) => {
        if (e.data === 'clear') this.skipTo(0)
        else this.push(e.data)
      }
    }
  }

  private push(samples: Float32Array): void {
    const count = samples.length / 2
    this.received += count
    for (let i = 0; i < count; i++) {
      const index = ((this.readIndex + this.available) % this.frames) * 2
      this.ring[index] = samples[i * 2] ?? 0
      this.ring[index + 1] = samples[i * 2 + 1] ?? 0
      if (this.available < this.frames) {
        this.available++
      } else {
        this.readIndex = (this.readIndex + 1) % this.frames
      }
    }
    if (this.available > sampleRate * MAX_LATENCY_SECONDS) this.skipTo(this.target)
  }

  /** Drops the oldest audio, leaving `frames` buffered. */
  private skipTo(frames: number): void {
    const skip = Math.floor(this.available - frames)
    if (skip <= 0) return
    this.readIndex = (this.readIndex + skip) % this.frames
    this.available -= skip
    this.level = this.available
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, right] = outputs[0] ?? []
    if (!left || !right) return true

    // Playback was stalled if rendering stopped while audio kept coming
    // (a long gap alone can be the hardware's buffering; lots of audio
    // alone, a display refresh the emulator missed).
    const now = Date.now()
    const gap = now - this.lastRender
    this.lastRender = now
    if (gap > TARGET_SECONDS * 1000 && this.received > this.target) this.skipTo(this.target)
    this.received = 0

    if (!this.primed) {
      if (this.available < sampleRate * PRIME_SECONDS) {
        left.fill(0)
        right.fill(0)
        return true
      }
      this.primed = true
      this.level = this.available
    }

    // Frames consumed per frame played: above 1 drains the buffer.
    this.level += (this.available - this.level) * LEVEL_SMOOTHING
    const error = (this.level - this.target) / this.target
    const step = 1 + Math.min(Math.max(error * SKEW_GAIN, -MAX_SKEW), MAX_SKEW)

    const { ring, frames } = this
    for (let i = 0; i < left.length; i++) {
      // Linear interpolation needs the frame after the current one.
      if (this.available < 2) {
        left.fill(0, i)
        right.fill(0, i)
        this.primed = false
        break
      }
      const a = this.readIndex * 2
      const b = ((this.readIndex + 1) % frames) * 2
      const t = this.fraction
      left[i] = (ring[a] ?? 0) + ((ring[b] ?? 0) - (ring[a] ?? 0)) * t
      right[i] = (ring[a + 1] ?? 0) + ((ring[b + 1] ?? 0) - (ring[a + 1] ?? 0)) * t

      this.fraction += step
      const advance = Math.floor(this.fraction)
      this.fraction -= advance
      this.readIndex = (this.readIndex + advance) % frames
      this.available -= advance
    }
    return true
  }
}

registerProcessor(PROCESSOR_NAME, GbAudioProcessor)
