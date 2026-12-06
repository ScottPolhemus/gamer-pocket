/**
 * Tilt math for MBC7 cartridges: turns the device's orientation into the
 * accelerometer reading the cartridge expects. Pure functions (tested in
 * tests/unit/tilt.test.ts).
 */

export type Vec3 = readonly [number, number, number]

const DEG = Math.PI / 180

/**
 * The "up" direction in device coordinates (x right, y toward the top of
 * the screen, z out of the screen), from DeviceOrientationEvent's beta (front-
 * back tilt) and gamma (left-right tilt), in degrees. This is what an
 * accelerometer at rest measures, in g.
 *
 * Orientation angles are used rather than DeviceMotionEvent because their
 * sign convention is the same in every browser.
 */
export function upFromOrientation(beta: number, gamma: number): Vec3 {
  const b = beta * DEG
  const g = gamma * DEG
  return [-Math.sin(g) * Math.cos(b), Math.sin(b), Math.cos(g) * Math.cos(b)]
}

/**
 * Rotates a device-frame vector into the screen's frame when the screen is
 * rotated by `angle` degrees (screen.orientation.angle).
 */
export function toScreenFrame([x, y, z]: Vec3, angle: number): Vec3 {
  const a = angle * DEG
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [x * c - y * s, x * s + y * c, z]
}

/** Roll and pitch of the device, in radians, from its "up" vector. */
export interface Attitude {
  /** Rotation about the screen's vertical axis; positive lowers the right side. */
  roll: number
  /** Rotation about the screen's horizontal axis; positive raises the top. */
  pitch: number
}

export function attitudeFromUp([x, y, z]: Vec3): Attitude {
  return { roll: Math.atan2(-x, z), pitch: Math.atan2(y, Math.hypot(x, z)) }
}

/**
 * The MBC7 reading, in g, for an attitude relative to the neutral one:
 * the gravity a cartridge held level in the neutral pose would feel after
 * the same rotation. Players hold a phone tilted toward them, so the pose
 * they start in counts as level. Matches SameBoy's frontends: x is negative
 * when the right side is lowered, y is negative when the top is raised.
 */
export function accelerometerReading(
  attitude: Attitude,
  neutral: Attitude,
): { x: number; y: number } {
  return {
    x: -Math.sin(wrapAngle(attitude.roll - neutral.roll)),
    y: -Math.sin(attitude.pitch - neutral.pitch),
  }
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

/** m/s² per g. */
export const STANDARD_GRAVITY = 9.80665

/**
 * How well a DeviceMotionEvent's accelerationIncludingGravity (m/s²) agrees
 * with the "up" vector from the device's orientation: about 1 when the
 * browser follows the spec (at rest the reading points up), about -1 when
 * its axes are inverted, as older iOS Safari's are. Averaged over readings,
 * its sign says which way to read DeviceMotionEvent.
 */
export function gravityAgreement([ax, ay, az]: Vec3, [ux, uy, uz]: Vec3): number {
  return (ax * ux + ay * uy + az * uz) / STANDARD_GRAVITY
}

/**
 * What the device's own movement adds to the MBC7 reading, in g, for an
 * acceleration in the screen's frame (m/s², spec convention). A real
 * cartridge's accelerometer feels movement as well as tilt: flicking the
 * Game Boy is how Kirby Tilt 'n' Tumble jumps. Axes as in
 * accelerometerReading (SameBoy's iOS app adds CoreMotion's user
 * acceleration the same way).
 */
export function motionReading([x, y]: Vec3): { x: number; y: number } {
  return { x: x / STANDARD_GRAVITY, y: -y / STANDARD_GRAVITY }
}
