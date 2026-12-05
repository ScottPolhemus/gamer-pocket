/** Messages from AudioOutput to the gb-audio worklet, on its node's port. */
export type GbAudioMessage =
  /** The port the emulator worker streams samples to. */
  | { type: 'port'; port: MessagePort }
  /**
   * The audio context has (re)started: drop audio buffered while it was
   * stopped or starting, beyond the latency aimed for.
   */
  | { type: 'started' }
