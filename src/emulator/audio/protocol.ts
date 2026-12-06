/** Messages from AudioOutput to the gb-audio worklet, on its node's port. */
export interface GbAudioMessage {
  /** The port the emulator worker streams to (see AudioStreamMessage). */
  port: MessagePort
}

/**
 * Messages from the emulator worker to the gb-audio worklet: interleaved
 * stereo samples, or 'clear' to drop those buffered (when emulation stops,
 * so that resuming doesn't play what came before).
 */
export type AudioStreamMessage = Float32Array<ArrayBuffer> | 'clear'
