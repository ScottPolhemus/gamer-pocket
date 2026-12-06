import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'

import { CORE, FRAME_BLENDING } from './config.ts'
import { EmulatorHost } from './emulator/EmulatorHost.ts'
import { GameInput } from './input/GameInput.ts'
import { Rumble } from './input/Rumble.ts'
import { GameLibrary } from './player/GameLibrary.ts'
import { migrateLegacyData } from './player/legacyMigration.ts'
import { PlayerController } from './player/PlayerController.ts'
import { Sensors } from './sensors/Sensors.ts'
import { findPalette } from './settings/palettes.ts'
import { settingsStore } from './settings/settings.ts'
import { App } from './ui/App.tsx'
import './ui/index.css'
import { PlayerContext } from './ui/PlayerContext.ts'
import { applyThemeColor } from './ui/useThemeChrome.ts'

// Apply the theme before anything renders, to avoid a flash of the default.
applyThemeColor(settingsStore.get().color)

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')
const root = createRoot(container)

try {
  const [emulator, library] = await Promise.all([
    EmulatorHost.create({ preloadCore: CORE }),
    GameLibrary.open(),
  ])
  await migrateLegacyData(library)

  const sensors = new Sensors({
    emulator,
    camera: () => settingsStore.get().camera,
    tiltSensitivity: () => settingsStore.get().tiltSensitivity,
    onNotice: (message) => {
      controller.showNotice(message)
    },
  })
  const rumble = new Rumble({ enabled: () => settingsStore.get().rumble })
  const controller = new PlayerController({
    emulator,
    sensors,
    rumble,
    library,
    core: () => CORE,
  })
  // Applies to every game loaded from now on.
  controller.setFrameBlending(FRAME_BLENDING)
  // The colours of original Game Boy games, kept up to date with the setting.
  let palette = settingsStore.get().palette
  controller.setPalette(findPalette(palette).colors)
  settingsStore.subscribe(() => {
    const next = settingsStore.get().palette
    if (next === palette) return
    palette = next
    controller.setPalette(findPalette(palette).colors)
  })
  const input = new GameInput(
    (mask) => {
      controller.setButtons(mask)
    },
    {
      onStick: (x, y) => {
        sensors.setStick(x, y)
      },
    },
  )
  await controller.init()

  root.render(
    <StrictMode>
      <PlayerContext value={{ controller, input, screen: emulator.canvas }}>
        <App />
      </PlayerContext>
    </StrictMode>,
  )
} catch (error) {
  console.error(error)
  root.render(
    <p style={{ color: 'white', padding: '2rem', fontFamily: 'sans-serif' }}>
      Gamer Pocket couldn&apos;t start in this browser.
    </p>,
  )
}

registerSW({ immediate: true })
