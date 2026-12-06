import { useRef, useState } from 'react'

import { usePlayerState } from '../PlayerContext.ts'
import { LibraryMenu } from './LibraryMenu.tsx'
import styles from './Menu.module.css'
import { PauseMenu } from './PauseMenu.tsx'
import { PrintoutsMenu } from './PrintoutsMenu.tsx'
import { SaveMenu } from './SaveMenu.tsx'
import { SettingsMenu } from './SettingsMenu.tsx'
import { useMenuNavigation } from './useMenuNavigation.ts'

export type MenuPage = 'home' | 'settings' | 'save' | 'printouts'

/**
 * The menus shown over the screen whenever a game isn't running. Each page
 * fills the screen; home is the pause menu while paused, else the library.
 */
export function AppMenu() {
  const { status, game } = usePlayerState()
  // The pages opened from home, so Back returns to the one before.
  const [pages, setPages] = useState<readonly MenuPage[]>([])
  const menuRef = useRef<HTMLDivElement>(null)
  const { navigating, onPointerDown, onKeyDown } = useMenuNavigation(menuRef)
  const selectedPage = pages.at(-1) ?? 'home'
  // The save menu only applies to a selected game.
  const page = selectedPage === 'save' && !game ? 'home' : selectedPage
  const open = (next: MenuPage) => {
    setPages((stack) => (next === 'home' ? [] : [...stack, next]))
  }
  const back = () => {
    setPages((stack) => stack.slice(0, -1))
  }

  return (
    <div
      ref={menuRef}
      className={styles.menu}
      data-nav={navigating ? 'joypad' : undefined}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      {page === 'home' &&
        (status === 'paused' ? <PauseMenu onNavigate={open} /> : <LibraryMenu onNavigate={open} />)}
      {page === 'settings' && <SettingsMenu onBack={back} />}
      {page === 'save' && (
        <SaveMenu
          onBack={back}
          onSettings={() => {
            open('settings')
          }}
          onImported={() => {
            open('home')
          }}
        />
      )}
      {page === 'printouts' && <PrintoutsMenu onBack={back} />}
    </div>
  )
}
