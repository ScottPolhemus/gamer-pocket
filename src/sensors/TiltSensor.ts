import {
  accelerometerReading,
  attitudeFromUp,
  toScreenFrame,
  upFromOrientation,
  type Attitude,
} from './tilt.ts'

/** Tilt (in g) when the mouse is at the edge of the screen, without a sensor. */
const POINTER_TILT = 0.5
/** Readings closer than this to the last one aren't sent. */
const EPSILON = 0.002
/** How long to wait for a sensor reading before suggesting the fallback. */
const SENSOR_TIMEOUT_MS = 1500

type PermissionRequest = () => Promise<string>

export interface TiltSensorOptions {
  /** Receives the accelerometer reading (see EmulatorCore.setAccelerometer). */
  onTilt: (x: number, y: number) => void
  /** Where the mouse tilts the game on devices without a sensor (the screen). */
  pointerArea: () => Element | null
  /** A short message for the player. */
  onNotice?: (message: string) => void
  target?: Window
}

/**
 * Feeds the device's tilt to an MBC7 cartridge's accelerometer, from
 * DeviceOrientationEvent. The pose the device is in when play starts counts
 * as level. Without a sensor (desktops), pointing the mouse at part of the
 * screen tilts the game toward it.
 */
export class TiltSensor {
  private readonly options: TiltSensorOptions
  private readonly target: Window
  private permission: Promise<boolean> | null = null
  private neutral: Attitude | null = null
  /** A reading has arrived since the sensor was started. */
  private sensing = false
  private last = { x: Number.NaN, y: Number.NaN }
  private stopListening: (() => void) | null = null
  /** Counts start() calls, so late callbacks from an earlier run are ignored. */
  private session = 0

  constructor(options: TiltSensorOptions) {
    this.options = options
    this.target = options.target ?? window
  }

  /**
   * Asks for motion access where the browser requires it (iOS Safari). Must
   * be called while handling a user gesture, such as the tap that starts a
   * game, so it is a separate step from start().
   */
  requestPermission(): void {
    const DeviceOrientation = (this.target as Window & typeof globalThis).DeviceOrientationEvent as
      { requestPermission?: PermissionRequest } | undefined
    const request = DeviceOrientation?.requestPermission
    if (!request || this.permission) return
    this.permission = request.call(DeviceOrientation).then(
      (result) => result === 'granted',
      () => false,
    )
  }

  get running(): boolean {
    return this.stopListening !== null
  }

  start(): void {
    if (this.stopListening) return
    const { target } = this
    const session = ++this.session
    // Missing before Safari 16.4.
    const orientation = target.screen.orientation as ScreenOrientation | undefined
    this.neutral = null
    this.sensing = false
    this.send(0, 0)

    const onOrientation = (event: DeviceOrientationEvent) => {
      if (event.beta === null || event.gamma === null) return
      this.sensing = true
      const attitude = attitudeFromUp(
        toScreenFrame(upFromOrientation(event.beta, event.gamma), orientation?.angle ?? 0),
      )
      this.neutral ??= attitude
      const { x, y } = accelerometerReading(attitude, this.neutral)
      this.send(x, y)
    }

    const onPointerMove = (event: PointerEvent) => {
      if (this.sensing || event.pointerType !== 'mouse') return
      const rect = this.options.pointerArea()?.getBoundingClientRect()
      if (!rect?.width || !rect.height) return
      const dx = (event.clientX - rect.left) / rect.width - 0.5
      const dy = (event.clientY - rect.top) / rect.height - 0.5
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        this.send(0, 0)
        return
      }
      // The screen tilts toward the pointer: right side or bottom lowered.
      this.send(-2 * dx * POINTER_TILT, -2 * dy * POINTER_TILT)
    }

    const onScreenRotate = () => {
      this.neutral = null
    }

    target.addEventListener('deviceorientation', onOrientation)
    target.addEventListener('pointermove', onPointerMove)
    orientation?.addEventListener('change', onScreenRotate)
    const timeout = target.setTimeout(() => {
      void this.explainMissingSensor(session)
    }, SENSOR_TIMEOUT_MS)

    this.stopListening = () => {
      target.removeEventListener('deviceorientation', onOrientation)
      target.removeEventListener('pointermove', onPointerMove)
      orientation?.removeEventListener('change', onScreenRotate)
      target.clearTimeout(timeout)
    }
  }

  stop(): void {
    this.stopListening?.()
    this.stopListening = null
  }

  private send(x: number, y: number): void {
    if (Math.abs(x - this.last.x) < EPSILON && Math.abs(y - this.last.y) < EPSILON) return
    this.last = { x, y }
    this.options.onTilt(x, y)
  }

  private async explainMissingSensor(session: number): Promise<void> {
    const stale = () => this.sensing || !this.running || session !== this.session
    if (stale()) return
    let granted = true
    if (this.permission) {
      // The permission prompt may still be open: give readings time to start.
      granted = await this.permission
      await new Promise((resolve) => this.target.setTimeout(resolve, SENSOR_TIMEOUT_MS))
    }
    if (stale()) return
    const { onNotice } = this.options
    if (!granted) onNotice?.('Motion access was denied, so tilting won’t work')
    else if (this.target.matchMedia('(hover: hover)').matches) {
      onNotice?.('No tilt sensor: point the mouse at the screen to tilt')
    } else onNotice?.('This device has no tilt sensor')
  }
}
