import { useEffect } from 'react'

import { useSettings } from '../settings/settings.ts'
import styles from '../ui/App.module.css'
import { Controls } from '../ui/controls/Controls.tsx'
import { usePlayerServices } from '../ui/PlayerContext.ts'
import { Screen } from '../ui/screen/Screen.tsx'
import { applyThemeColor } from '../ui/useThemeChrome.ts'
import { TileMenu } from './TileMenu.tsx'

/** Unmuted volume (as in the app). */
const VOLUME = 0.5

/** The player in a web tile: the app's screen and controls, with the tile's menus. */
export function TileApp() {
  const { controller, input } = usePlayerServices()
  const { color, muted } = useSettings()

  useEffect(() => {
    applyThemeColor(color)
  }, [color])
  useEffect(() => controller.connectLifecycle(), [controller])
  useEffect(() => input.connect(), [input])
  useEffect(() => {
    controller.setVolume(muted ? 0 : VOLUME)
  }, [controller, muted])

  return (
    <main className={styles.player}>
      <Screen>
        <TileMenu />
      </Screen>
      <Controls />
    </main>
  )
}
