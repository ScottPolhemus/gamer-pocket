import { useEffect } from 'react'

import { useSettings } from '../settings/settings.ts'
import styles from './App.module.css'
import { Controls } from './controls/Controls.tsx'
import { AppMenu } from './menu/AppMenu.tsx'
import { usePlayerServices } from './PlayerContext.ts'
import { Screen } from './screen/Screen.tsx'
import { useThemeChrome } from './useThemeChrome.ts'

/** Unmuted volume (matches the original app). */
const VOLUME = 0.5

export function App() {
  const { controller, input } = usePlayerServices()
  const { color, muted, frameBlending } = useSettings()

  useThemeChrome(color)
  useEffect(() => controller.connectLifecycle(), [controller])
  useEffect(() => input.connect(), [input])
  useEffect(() => {
    controller.setVolume(muted ? 0 : VOLUME)
  }, [controller, muted])
  useEffect(() => {
    controller.setFrameBlending(frameBlending)
  }, [controller, frameBlending])

  return (
    <main className={styles.player}>
      <Screen>
        <AppMenu />
      </Screen>
      <Controls />
    </main>
  )
}
