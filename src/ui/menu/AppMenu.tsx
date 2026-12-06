import { useRef, useState } from 'react'

import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import { LibraryMenu } from './LibraryMenu.tsx'
import styles from './Menu.module.css'
import { PaletteMenu } from './PaletteMenu.tsx'
import { PauseMenu } from './PauseMenu.tsx'
import { PrintoutsMenu } from './PrintoutsMenu.tsx'
import { SaveMenu } from './SaveMenu.tsx'
import { SettingsMenu } from './SettingsMenu.tsx'
import { useMenuNavigation } from './useMenuNavigation.ts'

export type MenuPage = 'home' | 'settings' | 'save' | 'printouts' | 'palette'
/**
 * A menu a button opens (its `opens`): a page, or the library from the
 * pause menu. Going back from it focuses that button again.
 */
export type MenuTarget = Exclude<MenuPage, 'home'> | 'library'
/** The view showing: a page, or home as the pause menu or the library. */
type View = Exclude<MenuPage, 'home'> | 'pause' | 'library'

/**
 * The menus shown over the screen whenever a game isn't running. Each page
 * fills the screen; home is the pause menu while paused, else the library.
 */
export function AppMenu() {
  const { controller } = usePlayerServices()
  const { status, game, monochrome } = usePlayerState()
  // The pages opened from home, so Back returns to the one before.
  const [pages, setPages] = useState<readonly MenuPage[]>([])
  // After going back: the menu left, whose button in the view returned to
  // gets the focus (while that view shows).
  const [returnFrom, setReturnFrom] = useState<{ target: MenuTarget; view: View } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const { navigating, onPointerDown, onKeyDown } = useMenuNavigation(menuRef)
  const selectedPage = pages.at(-1) ?? 'home'
  // The save menu only applies to a selected game, the palette menu to a
  // paused original Game Boy game.
  const page =
    (selectedPage === 'save' && !game) ||
    (selectedPage === 'palette' && (status !== 'paused' || !monochrome))
      ? 'home'
      : selectedPage
  const homeView: View = status === 'paused' ? 'pause' : 'library'
  const view: View = page === 'home' ? homeView : page
  const open = (next: MenuPage) => {
    setReturnFrom(null)
    setPages((stack) => (next === 'home' ? [] : [...stack, next]))
  }
  const back = () => {
    const previous = pages.at(-2)
    const to = previous && previous !== 'home' ? previous : homeView
    if (page !== 'home') setReturnFrom({ target: page, view: to })
    setPages((stack) => stack.slice(0, -1))
  }
  const returnToGame = () => {
    setReturnFrom({ target: 'library', view: 'pause' })
    void controller.returnToLastGame()
  }

  return (
    <div
      ref={menuRef}
      className={styles.menu}
      data-nav={navigating ? 'joypad' : undefined}
      data-return-from={returnFrom?.view === view ? returnFrom.target : undefined}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      {page === 'home' &&
        (status === 'paused' ? (
          <PauseMenu onNavigate={open} />
        ) : (
          <LibraryMenu onNavigate={open} onReturnToGame={returnToGame} />
        ))}
      {page === 'settings' && <SettingsMenu onBack={back} />}
      {page === 'save' && <SaveMenu onBack={back} onNavigate={open} />}
      {page === 'printouts' && <PrintoutsMenu onBack={back} />}
      {page === 'palette' && <PaletteMenu onBack={back} />}
    </div>
  )
}
