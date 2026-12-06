import type { CartridgeSensor } from '../emulator/cartridge.ts'
import type { EmulatorHost } from '../emulator/EmulatorHost.ts'
import type { SensorDriver } from '../player/PlayerController.ts'
import type { CameraSource } from '../settings/settings.ts'
import { CameraFeed } from './CameraFeed.ts'
import { TiltSensor } from './TiltSensor.ts'

export interface SensorsOptions {
  emulator: Pick<EmulatorHost, 'canvas' | 'setAccelerometer' | 'setCameraImage'>
  /** The camera Game Boy Camera cartridges see; read whenever play starts. */
  camera: () => CameraSource
  /** Scales tilt (see TiltSensorOptions.sensitivity). */
  tiltSensitivity: () => number
  /** A short message for the player. */
  onNotice: (message: string) => void
}

/** The device sensors that cartridges can use, fed to the emulator. */
export class Sensors implements SensorDriver {
  private readonly tilt: TiltSensor
  private readonly camera: CameraFeed
  private readonly cameraSource: () => CameraSource

  constructor({ emulator, camera, tiltSensitivity, onNotice }: SensorsOptions) {
    this.cameraSource = camera
    this.camera = new CameraFeed({
      onFrame: (pixels) => {
        emulator.setCameraImage(pixels)
      },
      onNotice,
    })
    this.tilt = new TiltSensor({
      onTilt: (x, y) => {
        emulator.setAccelerometer(x, y)
      },
      pointerArea: () => emulator.canvas,
      onNotice,
      sensitivity: tiltSensitivity,
    })
  }

  /** A gamepad's right stick, which tilts tilt cartridges. */
  setStick(x: number, y: number): void {
    this.tilt.setStick(x, y)
  }

  requestPermission(sensor: CartridgeSensor): void {
    // The camera's permission prompt needs no user gesture.
    if (sensor === 'accelerometer') this.tilt.requestPermission()
  }

  activate(sensor: CartridgeSensor | null): void {
    if (sensor === 'accelerometer') this.tilt.start()
    else this.tilt.stop()

    const source = this.cameraSource()
    if (sensor === 'camera' && source !== 'off') void this.camera.start(source)
    else this.camera.stop()
  }
}
