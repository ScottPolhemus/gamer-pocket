import { usePlayerServices } from '../PlayerContext.ts'
import styles from './Menu.module.css'

export function PauseMenu({ onManageSave }: { onManageSave: () => void }) {
  const { controller } = usePlayerServices()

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
      <button type="button" className={styles.button} onClick={onManageSave}>
        Manage Save
      </button>
    </>
  )
}
