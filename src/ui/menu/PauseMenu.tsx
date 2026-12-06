import { findPalette } from '../../settings/palettes.ts'
import {
  CAMERA_SOURCES,
  settingsStore,
  TILT_SENSITIVITIES,
  useSettings,
} from '../../settings/settings.ts'
import { Icon } from '../Icon.tsx'
import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import type { MenuPage } from './AppMenu.tsx'
import styles from './Menu.module.css'
import { IconButton, MenuView, MuteButton, Tile } from './MenuView.tsx'

export function PauseMenu({ onNavigate }: { onNavigate: (page: MenuPage) => void }) {
  const { controller } = usePlayerServices()
  const { game, sensor, monochrome, printouts } = usePlayerState()
  const { camera, tiltSensitivity, palette } = useSettings()

  const cameraIndex = CAMERA_SOURCES.findIndex(({ value }) => value === camera)
  const nextCamera = CAMERA_SOURCES[(cameraIndex + 1) % CAMERA_SOURCES.length] ?? CAMERA_SOURCES[0]

  const tiltIndex = TILT_SENSITIVITIES.findIndex(({ value }) => value === tiltSensitivity)
  const nextTilt =
    TILT_SENSITIVITIES[(tiltIndex + 1) % TILT_SENSITIVITIES.length] ?? TILT_SENSITIVITIES[0]

  return (
    <MenuView
      title={game?.title ?? 'Paused'}
      subtitle="Paused"
      actions={
        <>
          <IconButton
            icon="settings"
            label="Settings"
            opens="settings"
            onClick={() => {
              onNavigate('settings')
            }}
          />
          <MuteButton />
        </>
      }
      footer={
        <button
          type="button"
          className={styles.primary}
          data-nav-default
          onClick={() => void controller.resume()}
        >
          <Icon name="play" />
          Resume
        </button>
      }
    >
      <div className={styles.tiles}>
        <Tile icon="restart" label="Restart" onClick={() => void controller.restart()} />
        {game && (
          <Tile
            icon="write"
            label="Manage Save"
            opens="save"
            onClick={() => {
              onNavigate('save')
            }}
          />
        )}
        <Tile
          icon="cartridge"
          label="Change Game"
          opens="library"
          onClick={() => void controller.changeGame()}
        />
        {monochrome && (
          // Game Boy Color games choose their own colours.
          <Tile
            icon="palette"
            label="Palette"
            value={findPalette(palette).label}
            opens="palette"
            onClick={() => {
              onNavigate('palette')
            }}
          />
        )}
        {sensor === 'camera' && (
          // Cycles through the cameras; the camera is off until play resumes.
          <Tile
            icon="camera"
            label="Camera"
            value={CAMERA_SOURCES[cameraIndex]?.label}
            onClick={() => {
              settingsStore.update({ camera: nextCamera.value })
            }}
          />
        )}
        {sensor === 'accelerometer' && (
          // Scales tilt and flicks, for games that need large movements.
          <Tile
            icon="tilt"
            label="Tilt"
            value={TILT_SENSITIVITIES[tiltIndex]?.label}
            onClick={() => {
              settingsStore.update({ tiltSensitivity: nextTilt.value })
            }}
          />
        )}
        {printouts > 0 && (
          <Tile
            icon="print"
            label="Printouts"
            opens="printouts"
            value={String(printouts)}
            onClick={() => {
              onNavigate('printouts')
            }}
          />
        )}
      </div>
    </MenuView>
  )
}
