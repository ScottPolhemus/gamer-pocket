/**
 * Audio worklet that plays interleaved stereo samples streamed from the
 * emulator worker through a MessagePort, via a ring buffer.
 *
 * The emulator runs on the worker's clock, so the buffer level drifts
 * slightly; latency is bounded by dropping the oldest samples when the
 * buffer runs long, and playback re-primes after an underrun to avoid
 * crackling.
 */
const PROCESSOR_NAME = 'gb-audio'

const CAPACITY_SECONDS = 0.5
/** Buffered audio to accumulate before (re)starting playback. */
const PRIME_SECONDS = 0.04
/** Above this much buffered audio, skip ahead to TARGET_SECONDS. */
const MAX_LATENCY_SECONDS = 0.15
const TARGET_SECONDS = 0.06

class GbAudioProcessor extends AudioWorkletProcessor {
  private readonly ring = new Float32Array(Math.ceil(sampleRate * CAPACITY_SECONDS) * 2)
  private readonly frames = this.ring.length / 2
  private readIndex = 0 // in frames
  private available = 0 // in frames
  private primed = false

  constructor() {
    super()
    this.port.onmessage = (event: MessageEvent<{ port: MessagePort }>) => {
      event.data.port.onmessage = (e: MessageEvent<Float32Array>) => {
        this.push(e.data)
      }
    }
  }

  private push(samples: Float32Array): void {
    const count = samples.length / 2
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

    if (this.available > sampleRate * MAX_LATENCY_SECONDS) {
      const skip = this.available - Math.floor(sampleRate * TARGET_SECONDS)
      this.readIndex = (this.readIndex + skip) % this.frames
      this.available -= skip
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, right] = outputs[0] ?? []
    if (!left || !right) return true

    if (!this.primed) {
      if (this.available < sampleRate * PRIME_SECONDS) {
        left.fill(0)
        right.fill(0)
        return true
      }
      this.primed = true
    }

    for (let i = 0; i < left.length; i++) {
      if (this.available === 0) {
        left.fill(0, i)
        right.fill(0, i)
        this.primed = false
        break
      }
      const index = this.readIndex * 2
      left[i] = this.ring[index] ?? 0
      right[i] = this.ring[index + 1] ?? 0
      this.readIndex = (this.readIndex + 1) % this.frames
      this.available--
    }
    return true
  }
}

registerProcessor(PROCESSOR_NAME, GbAudioProcessor)
