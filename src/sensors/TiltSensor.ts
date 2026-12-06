import {
  accelerometerReading,
  attitudeFromUp,
  gravityAgreement,
  motionReading,
  STANDARD_GRAVITY,
  toScreenFrame,
  upFromOrientation,
  type Attitude,
  type Vec3,
} from './tilt.ts'

/**
 * Tilt (in g) when the mouse is at the edge of the screen (without a
 * sensor), or a gamepad's right stick is pushed all the way.
 */
const POINTER_TILT = 0.5
/** Readings closer than this to the last one aren't sent. */
const EPSILON = 0.002
/** How long to wait for a sensor reading before suggesting the fallback. */
const SENSOR_TIMEOUT_MS = 1500
/** Weight of each motion reading in the running vote on its sign convention. */
const CONVENTION_WEIGHT = 0.05

type PermissionRequest = () => Promise<string>

export interface TiltSensorOptions {
  /** Receives the accelerometer reading (see EmulatorCore.setAccelerometer). */
  onTilt: (x: number, y: number) => void
  /** Where the mouse tilts the game on devices without a sensor (the screen). */
  pointerArea: () => Element | null
  /** A short message for the player. */
  onNotice?: (message: string) => void
  /** Multiplies the whole reading (1 = like the real cartridge). Read on every reading. */
  sensitivity?: () => number
  target?: Window
}

/**
 * Feeds the device's tilt and movement to an MBC7 cartridge's
 * accelerometer: tilt from DeviceOrientationEvent (the pose the device is in
 * when play starts counts as level) plus movement from DeviceMotionEvent, so
 * that flicks register as they would on the real cartridge. Without a sensor
 * (desktops), pointing the mouse at part of the screen tilts the game toward
 * it. A gamepad's right stick tilts it too, taking over from the other
 * sources while it is pushed.
 */
export class TiltSensor {
  private readonly options: TiltSensorOptions
  private readonly target: Window
  private permission: Promise<boolean> | null = null
  private neutral: Attitude | null = null
  /** A reading has arrived since the sensor was started. */
  private sensing = false
  private last = { x: Number.NaN, y: Number.NaN }
  /** The tilt from the sensor or the mouse. */
  private reading = { x: 0, y: 0 }
  /** What the device's movement adds to the reading. */
  private motion = { x: 0, y: 0 }
  /** The latest "up" vector in device coordinates (from the orientation). */
  private up: Vec3 | null = null
  /**
   * Running vote on whether DeviceMotionEvent follows the spec (positive) or
   * is inverted (negative). Kept across starts: it's the browser's property.
   */
  private convention = 0
  /** A gamepad's right stick, from -1 to 1. */
  private stick = { x: 0, y: 0 }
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
    this.reading = { x: 0, y: 0 }
    this.motion = { x: 0, y: 0 }
    this.up = null
    this.last = { x: Number.NaN, y: Number.NaN }
    this.send()

    const onOrientation = (event: DeviceOrientationEvent) => {
      if (event.beta === null || event.gamma === null) return
      this.sensing = true
      this.up = upFromOrientation(event.beta, event.gamma)
      const attitude = attitudeFromUp(toScreenFrame(this.up, orientation?.angle ?? 0))
      this.neutral ??= attitude
      this.reading = accelerometerReading(attitude, this.neutral)
      this.send()
    }

    const onMotion = (event: DeviceMotionEvent) => {
      const { up } = this
      const withGravity = vector(event.accelerationIncludingGravity)
      if (withGravity && up) {
        this.convention += CONVENTION_WEIGHT * (gravityAgreement(withGravity, up) - this.convention)
      }
      const sign = this.convention < 0 ? -1 : 1
      const acceleration = vector(event.acceleration)
      let linear: Vec3
      if (acceleration) linear = scale(acceleration, sign)
      // Without a linear acceleration sensor, take the gravity out ourselves.
      else if (withGravity && up) {
        const [x, y, z] = scale(withGravity, sign)
        linear = [
          x - up[0] * STANDARD_GRAVITY,
          y - up[1] * STANDARD_GRAVITY,
          z - up[2] * STANDARD_GRAVITY,
        ]
      } else return
      this.motion = motionReading(toScreenFrame(linear, orientation?.angle ?? 0))
      this.send()
    }

    const onPointerMove = (event: PointerEvent) => {
      if (this.sensing || event.pointerType !== 'mouse') return
      const rect = this.options.pointerArea()?.getBoundingClientRect()
      if (!rect?.width || !rect.height) return
      const dx = (event.clientX - rect.left) / rect.width - 0.5
      const dy = (event.clientY - rect.top) / rect.height - 0.5
      const inside = Math.abs(dx) <= 0.5 && Math.abs(dy) <= 0.5
      // The screen tilts toward the pointer: right side or bottom lowered.
      this.reading = inside ? tiltToward(2 * dx, 2 * dy) : { x: 0, y: 0 }
      this.send()
    }

    const onScreenRotate = () => {
      this.neutral = null
    }

    target.addEventListener('deviceorientation', onOrientation)
    target.addEventListener('devicemotion', onMotion)
    target.addEventListener('pointermove', onPointerMove)
    orientation?.addEventListener('change', onScreenRotate)
    const timeout = target.setTimeout(() => {
      void this.explainMissingSensor(session)
    }, SENSOR_TIMEOUT_MS)

    this.stopListening = () => {
      target.removeEventListener('deviceorientation', onOrientation)
      target.removeEventListener('devicemotion', onMotion)
      target.removeEventListener('pointermove', onPointerMove)
      orientation?.removeEventListener('change', onScreenRotate)
      target.clearTimeout(timeout)
    }
  }

  stop(): void {
    this.stopListening?.()
    this.stopListening = null
  }

  /** A gamepad's right stick (x right, y down, from -1 to 1; 0 at rest). */
  setStick(x: number, y: number): void {
    this.stick = { x, y }
    if (this.running) this.send()
  }

  private send(): void {
    const { stick, reading, motion } = this
    const tilt =
      stick.x || stick.y
        ? tiltToward(stick.x, stick.y)
        : { x: reading.x + motion.x, y: reading.y + motion.y }
    const sensitivity = this.options.sensitivity?.() ?? 1
    const x = tilt.x * sensitivity
    const y = tilt.y * sensitivity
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
    // The mouse and a gamepad's right stick work either way.
    const fallback = this.target.matchMedia('(hover: hover)').matches
      ? 'tilt with the mouse over the screen, or a right stick'
      : 'tilt with a controller’s right stick'
    this.options.onNotice?.(
      granted ? `No tilt sensor: ${fallback}` : `Motion access was denied: ${fallback}`,
    )
  }
}

/**
 * The reading when the side at (dx, dy) is lowered (-1 to 1, x right, y
 * down): the screen tilts toward the pointer or the way the stick is pushed.
 */
function tiltToward(dx: number, dy: number): { x: number; y: number } {
  return { x: -dx * POINTER_TILT, y: -dy * POINTER_TILT }
}

function vector(value: DeviceMotionEventAcceleration | null): Vec3 | null {
  if (value?.x == null || value.y == null || value.z == null) return null
  return [value.x, value.y, value.z]
}

function scale([x, y, z]: Vec3, factor: number): Vec3 {
  return [x * factor, y * factor, z * factor]
}
