import type { CartridgeSensor } from '../emulator/cartridge.ts'
import type { EmulatorHost } from '../emulator/EmulatorHost.ts'
import type { SensorDriver } from '../player/PlayerController.ts'
import { TiltSensor } from './TiltSensor.ts'

export interface SensorsOptions {
  emulator: Pick<EmulatorHost, 'canvas' | 'setAccelerometer'>
  /** A short message for the player. */
  onNotice: (message: string) => void
}

/** The device sensors that cartridges can use, fed to the emulator. */
export class Sensors implements SensorDriver {
  private readonly tilt: TiltSensor

  constructor({ emulator, onNotice }: SensorsOptions) {
    this.tilt = new TiltSensor({
      onTilt: (x, y) => {
        emulator.setAccelerometer(x, y)
      },
      pointerArea: () => emulator.canvas,
      onNotice,
    })
  }

  requestPermission(sensor: CartridgeSensor): void {
    if (sensor === 'accelerometer') this.tilt.requestPermission()
  }

  activate(sensor: CartridgeSensor | null): void {
    if (sensor === 'accelerometer') this.tilt.start()
    else this.tilt.stop()
  }
}
