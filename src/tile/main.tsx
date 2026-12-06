import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { CORE, FRAME_BLENDING, TILE } from '../config.ts'
import { EmulatorHost } from '../emulator/EmulatorHost.ts'
import { GameInput } from '../input/GameInput.ts'
import { Rumble } from '../input/Rumble.ts'
import { GameLibrary } from '../player/GameLibrary.ts'
import { LAST_GAME_KEY, PlayerController } from '../player/PlayerController.ts'
import { Sensors } from '../sensors/Sensors.ts'
import { settingsStore } from '../settings/settings.ts'
import '../ui/index.css'
import { PlayerContext } from '../ui/PlayerContext.ts'
import { applyThemeColor } from '../ui/useThemeChrome.ts'
import { memoryStorage } from './memoryStorage.ts'
import { TileApp } from './TileApp.tsx'

// A web tile: one game, with its publisher's settings (see scripts/tile.ts).
const tile = TILE
if (!tile) throw new Error('Not a tile build')

applyThemeColor(settingsStore.get().color)

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root element')
const root = createRoot(container)

try {
  const [emulator, library] = await Promise.all([
    EmulatorHost.create({ preloadCore: CORE }),
    // Its own database, should a host ever give tiles a shared origin.
    GameLibrary.open(`gamer-pocket-tile-${tile.game.id.slice(0, 16)}`),
  ])

  const sensors = new Sensors({
    emulator,
    camera: () => settingsStore.get().camera,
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
    // Tiles usually start with empty storage; if this one kept a save, its
    // pause screen shows.
    storage: memoryStorage({ [LAST_GAME_KEY]: tile.game.id }),
    catalog: [
      { id: tile.game.id, title: tile.game.title, url: tile.romUrl, license: tile.game.license },
    ],
    core: () => CORE,
    cores: [CORE],
    romSource: (id) => (id === tile.game.id ? tile.romSource : null),
  })
  controller.setFrameBlending(FRAME_BLENDING)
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
  if (controller.getState().game?.id !== tile.game.id) await controller.selectGame(tile.game.id)

  root.render(
    <StrictMode>
      <PlayerContext value={{ controller, input, screen: emulator.canvas }}>
        <TileApp />
      </PlayerContext>
    </StrictMode>,
  )
} catch (error) {
  console.error(error)
  root.render(
    <p style={{ color: 'white', padding: '2rem', fontFamily: 'sans-serif' }}>
      This game couldn&apos;t start here. Try it in{' '}
      <a href={tile.appUrl} style={{ color: 'inherit' }}>
        Gamer Pocket
      </a>
      .
    </p>,
  )
}
