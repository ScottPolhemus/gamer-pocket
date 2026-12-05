import {
  CAMERA_SOURCES,
  settingsStore,
  useSettings,
  type CameraSource,
} from '../../settings/settings.ts'
import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import styles from './Menu.module.css'

export function PauseMenu({ onManageSave }: { onManageSave: () => void }) {
  const { controller } = usePlayerServices()
  const { sensor } = usePlayerState()
  const { camera } = useSettings()

  const manageSave = (
    <button type="button" className={styles.button} onClick={onManageSave}>
      Manage Save
    </button>
  )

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
      {sensor === 'camera' ? (
        <div className={styles.horizontal}>
          {manageSave}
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
        </div>
      ) : (
        manageSave
      )}
    </>
  )
}
