import { useState } from 'react'

import { usePlayerState } from '../PlayerContext.ts'
import { LibraryMenu } from './LibraryMenu.tsx'
import styles from './Menu.module.css'
import { PauseMenu } from './PauseMenu.tsx'
import { PrintoutsMenu } from './PrintoutsMenu.tsx'
import { SaveMenu } from './SaveMenu.tsx'
import { SettingsMenu } from './SettingsMenu.tsx'

export type MenuPage = 'home' | 'settings' | 'save' | 'printouts'

/**
 * The menus shown over the screen whenever a game isn't running. Each page
 * fills the screen; home is the pause menu while paused, else the library.
 */
export function AppMenu() {
  const { status, game } = usePlayerState()
  const [selectedPage, setPage] = useState<MenuPage>('home')
  // The save menu only applies to a selected game.
  const page = selectedPage === 'save' && !game ? 'home' : selectedPage
  const home = () => {
    setPage('home')
  }

  return (
    <div className={styles.menu}>
      {page === 'home' &&
        (status === 'paused' ? (
          <PauseMenu onNavigate={setPage} />
        ) : (
          <LibraryMenu onNavigate={setPage} />
        ))}
      {page === 'settings' && <SettingsMenu onBack={home} />}
      {page === 'save' && <SaveMenu onBack={home} />}
      {page === 'printouts' && <PrintoutsMenu onBack={home} />}
    </div>
  )
}
