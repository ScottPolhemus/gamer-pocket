import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import { FileButton } from './FileButton.tsx'
import styles from './Menu.module.css'

export function StartMenu() {
  const { controller } = usePlayerServices()
  const { status, games, game, hasSaveState } = usePlayerState()

  return (
    <>
      <div className={styles.group}>
        {games.length > 0 && (
          <select
            className={styles.select}
            aria-label="Game"
            value={game?.id ?? ''}
            onChange={(event) => void controller.selectGame(event.target.value || null)}
          >
            <option value="">Select game</option>
            {games.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        )}
        {!game && (
          <FileButton
            label="Add ROM File"
            accept=".gb,.gbc"
            onFile={(file) => void controller.addRomFile(file)}
          />
        )}
      </div>
      {status === 'loading' && <h2 className={styles.title}>Loading...</h2>}
      {status === 'ready' && (
        <div className={styles.horizontal}>
          <button type="button" className={styles.button} onClick={() => void controller.start()}>
            Start
          </button>
          {hasSaveState && (
            <button
              type="button"
              className={styles.button}
              onClick={() => void controller.resume()}
            >
              Resume
            </button>
          )}
        </div>
      )}
    </>
  )
}
