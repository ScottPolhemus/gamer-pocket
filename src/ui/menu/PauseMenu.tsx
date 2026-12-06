import {
  CAMERA_SOURCES,
  settingsStore,
  TILT_SENSITIVITIES,
  useSettings,
  type CameraSource,
  type TiltSensitivity,
} from '../../settings/settings.ts'
import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import styles from './Menu.module.css'

export function PauseMenu({ onManageSave }: { onManageSave: () => void }) {
  const { controller } = usePlayerServices()
  const { sensor } = usePlayerState()
  const { camera, tiltSensitivity } = useSettings()

  const manageSave = (
    <button type="button" className={styles.button} onClick={onManageSave}>
      Manage Save
    </button>
  )

  // Settings for the sensor in the game's cartridge.
  let sensorSetting = null
  if (sensor === 'camera') {
    sensorSetting = (
      <select
        className={styles.select}
        aria-label="Camera"
        value={camera}
        onChange={(event) => {
          settingsStore.update({ camera: event.target.value as CameraSource })
        }}
      >
        {CAMERA_SOURCES.map(({ label, value }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    )
  } else if (sensor === 'accelerometer') {
    sensorSetting = (
      <select
        className={styles.select}
        aria-label="Tilt sensitivity"
        value={tiltSensitivity}
        onChange={(event) => {
          settingsStore.update({ tiltSensitivity: Number(event.target.value) as TiltSensitivity })
        }}
      >
        {TILT_SENSITIVITIES.map(({ label, value }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    )
  }

  return (
    <>
      <h2 className={styles.title}>Paused - Tap screen to resume</h2>
      <div className={styles.horizontal}>
        <button type="button" className={styles.button} onClick={() => void controller.restart()}>
          Restart
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={() => void controller.changeGame()}
        >
          Change ROM
        </button>
      </div>
      {sensorSetting ? (
        <div className={styles.horizontal}>
          {manageSave}
          {sensorSetting}
        </div>
      ) : (
        manageSave
      )}
    </>
  )
}
