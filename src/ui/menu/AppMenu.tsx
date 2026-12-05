import { useState } from 'react'

import { settingsStore, useSettings } from '../../settings/settings.ts'
import { Icon } from '../Icon.tsx'
import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import styles from './Menu.module.css'
import { PauseMenu } from './PauseMenu.tsx'
import { PrintoutsMenu } from './PrintoutsMenu.tsx'
import { SaveMenu } from './SaveMenu.tsx'
import { SettingsMenu } from './SettingsMenu.tsx'
import { StartMenu } from './StartMenu.tsx'

type Page = 'main' | 'settings' | 'save' | 'printouts'

/** The menus shown on the screen whenever a game isn't running. */
export function AppMenu() {
  const { controller } = usePlayerServices()
  const { status, game, error, printouts } = usePlayerState()
  const { muted } = useSettings()
  const [selectedPage, setPage] = useState<Page>('main')
  // The save menu only applies to a selected game.
  const page = selectedPage === 'save' && !game ? 'main' : selectedPage

  const paused = status === 'paused'

  return (
    <div className={styles.menu}>
      <div
        className={[
          styles.body,
          page === 'main' && paused ? styles.bodyPaused : '',
          page === 'printouts' ? styles.bodyScroll : '',
        ].join(' ')}
      >
        {error && (
          <p
            className={styles.error}
            role="alert"
            onClick={() => {
              controller.dismissError()
            }}
          >
            {error}
          </p>
        )}
        {page === 'main' &&
          (paused ? (
            <PauseMenu
              onManageSave={() => {
                setPage('save')
              }}
            />
          ) : (
            <StartMenu />
          ))}
        {page === 'settings' && <SettingsMenu />}
        {page === 'save' && <SaveMenu />}
        {page === 'printouts' && <PrintoutsMenu />}
      </div>
      <div className={styles.footer}>
        {page === 'main' ? (
          <>
            <label className={styles.toggle}>
              <input
                className={styles.toggleInput}
                type="checkbox"
                checked={muted}
                onChange={(event) => {
                  settingsStore.update({ muted: event.target.checked })
                }}
              />
              <span className={styles.toggleOutline}>
                <Icon name={muted ? 'volumeOff' : 'volumeUp'} />
              </span>
              <span className={styles.toggleText}>Mute</span>
            </label>
            {printouts > 0 && (
              <button
                type="button"
                className={styles.toggle}
                aria-label={`Printouts (${String(printouts)})`}
                title="Printouts"
                onClick={() => {
                  setPage('printouts')
                }}
              >
                <span className={styles.toggleOutline}>
                  <Icon name="print" />
                </span>
              </button>
            )}
            <button
              type="button"
              className={styles.toggle}
              onClick={() => {
                setPage('settings')
              }}
            >
              <span className={styles.toggleText}>Settings</span>
              <span className={styles.toggleOutline}>
                <Icon name="settings" />
              </span>
            </button>
          </>
        ) : (
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              setPage('main')
            }}
          >
            Back
          </button>
        )}
      </div>
    </div>
  )
}
