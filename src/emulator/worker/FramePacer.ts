/**
 * Decides how much emulated time each display refresh advances.
 *
 * A Game Boy shows 59.73 frames a second (4194304 / 70224 Hz), a touch
 * slower than most displays. Emulating in real time on a 60 Hz display shows
 * one frame twice every 3.7 s, a visible hitch when scrolling. So when the
 * display's refresh rate is within LOCK_TOLERANCE of a whole multiple or
 * fraction of the Game Boy's (60, 120 or 30 Hz, say), every refresh advances
 * exactly that many Game Boy frames, and every frame is shown for the same
 * time: the game runs that much fast (0.46% at 60 Hz), and the audio
 * worklet plays correspondingly faster to keep up. Other displays (90, 144 Hz
 * or uneven refreshes) get real time.
 *
 * The refresh rate is measured from the frame times passed to next().
 */
export const FRAME_SECONDS = 70224 / 4194304

/** Lock to the display within this fraction of real speed... */
const LOCK_TOLERANCE = 0.006
/** ...and stay locked within this one. */
const UNLOCK_TOLERANCE = 0.008
/** Measure for this long before locking. */
const MIN_MEASURE_MS = 500
/** Measure over about this long (older refreshes count for less). */
const MEASURE_WINDOW_MS = 4000
/** Gaps longer than this (a stall, or a hidden page) aren't measured. */
const MAX_MEASURED_GAP_MS = 250
/** The longest stretch of real time emulated at once (after a stall). */
const MAX_STEP_SECONDS = 0.1

export class FramePacer {
  private last: number | null = null
  /** Refresh interval estimate, in ms. */
  private interval: number | null = null
  /** Time over which `refreshes` refreshes were seen, in ms. */
  private measuredTime = 0
  private refreshes = 0
  /** Emulated seconds per refresh while locked. */
  private locked: number | null = null

  /** Emulated seconds per display refresh, or null for real time. */
  get lockedStep(): number | null {
    return this.locked
  }

  /** Forgets the last frame time, so a pause isn't emulated. */
  restart(): void {
    this.last = null
  }

  /** Returns the seconds of emulation due at frame time `time` (in ms). */
  next(time: number): number {
    const last = this.last
    this.last = time
    if (last === null) return 0
    const delta = time - last
    if (delta <= 0) return 0

    const refreshes = this.measure(delta)
    const seconds = this.locked !== null ? refreshes * this.locked : delta / 1000
    return Math.min(seconds, MAX_STEP_SECONDS)
  }

  /** Updates the refresh rate estimate. Returns the refreshes `delta` spans. */
  private measure(delta: number): number {
    if (delta > MAX_MEASURED_GAP_MS) return Math.round(delta / (this.interval ?? delta))
    if (this.interval === null || delta < this.interval * 0.75) {
      // The first refresh, or a faster rate than measured: start over.
      this.interval = delta
      this.measuredTime = 0
      this.refreshes = 0
      this.locked = null
    }
    // Longer gaps are refreshes the page missed (or a slower rate, which
    // whole numbers of refreshes still describe).
    const refreshes = Math.max(1, Math.round(delta / this.interval))
    this.measuredTime += delta
    this.refreshes += refreshes
    if (this.measuredTime > MEASURE_WINDOW_MS) {
      this.measuredTime /= 2
      this.refreshes /= 2
    }
    this.interval = this.measuredTime / this.refreshes
    if (this.measuredTime >= MIN_MEASURE_MS) this.updateLock()
    return refreshes
  }

  private updateLock(): void {
    if (this.interval === null) return
    // Game Boy frames per refresh: a whole number, or one over one.
    const ratio = this.interval / 1000 / FRAME_SECONDS
    const frames = ratio >= 1 ? Math.round(ratio) : 1 / Math.round(1 / ratio)
    const error = Math.abs(ratio / frames - 1)
    const tolerance = this.locked !== null ? UNLOCK_TOLERANCE : LOCK_TOLERANCE
    this.locked = error <= tolerance ? frames * FRAME_SECONDS : null
  }
}
