import { useEffect, useRef, useState } from 'react'

import { TILE } from '../config.ts'
import { handoffUrl } from '../player/handoff.ts'
import {
  CAMERA_SOURCES,
  SCREEN_FILTERS,
  settingsStore,
  THEME_COLORS,
  useSettings,
} from '../settings/settings.ts'
import { Icon } from '../ui/Icon.tsx'
import styles from '../ui/menu/Menu.module.css'
import { IconButton, MenuView, MuteButton, Tile } from '../ui/menu/MenuView.tsx'
import { PrintoutsMenu } from '../ui/menu/PrintoutsMenu.tsx'
import { SaveMenu } from '../ui/menu/SaveMenu.tsx'
import { useMenuNavigation } from '../ui/menu/useMenuNavigation.ts'
import { usePlayerServices, usePlayerState } from '../ui/PlayerContext.ts'

type TilePage = 'home' | 'save' | 'printouts' | 'settings' | 'continue'
type Navigate = (page: TilePage) => void

function tileConfig() {
  if (!TILE) throw new Error('Not a tile build')
  return TILE
}

/**
 * A web tile's menus: the game's start and pause menus, its save, its
 * printouts, and a way to continue in the app (which is also where the
 * settings, fixed here by the tile's publisher, can be changed).
 */
export function TileMenu() {
  const { status } = usePlayerState()
  const [pages, setPages] = useState<readonly TilePage[]>([])
  const menuRef = useRef<HTMLDivElement>(null)
  const { navigating, onPointerDown, onKeyDown } = useMenuNavigation(menuRef)
  const page = pages.at(-1) ?? 'home'
  const open: Navigate = (next) => {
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
        (status === 'paused' ? <PauseMenu onNavigate={open} /> : <StartMenu onNavigate={open} />)}
      {page === 'save' && (
        <SaveMenu
          onBack={back}
          onSettings={() => {
            open('settings')
          }}
          onImported={() => {
            open('home')
          }}
          note="Progress in this tile isn't kept once you close it. Export a save file to keep it, or continue in Gamer Pocket."
        />
      )}
      {page === 'printouts' && <PrintoutsMenu onBack={back} />}
      {page === 'settings' && <SettingsMenu onBack={back} onNavigate={open} />}
      {page === 'continue' && <ContinueMenu onBack={back} />}
    </div>
  )
}

function HeaderActions({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <>
      <IconButton
        icon="settings"
        label="Settings"
        onClick={() => {
          onNavigate('settings')
        }}
      />
      <MuteButton />
    </>
  )
}

function ContinueTile({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <Tile
      icon="openInNew"
      label="Continue in App"
      onClick={() => {
        onNavigate('continue')
      }}
    />
  )
}

/** Before the game is started. */
function StartMenu({ onNavigate }: { onNavigate: Navigate }) {
  const { controller } = usePlayerServices()
  const { status, game, hasSaveState } = usePlayerState()
  const tile = tileConfig()

  let footer
  if (status === 'loading') {
    footer = <p className={styles.hint}>Loading…</p>
  } else if (status === 'ready') {
    footer = hasSaveState ? (
      <>
        <button
          type="button"
          className={styles.primary}
          data-nav-default
          onClick={() => void controller.resume()}
        >
          <Icon name="play" />
          Resume
        </button>
        <button type="button" className={styles.secondary} onClick={() => void controller.start()}>
          Start Over
        </button>
      </>
    ) : (
      <button
        type="button"
        className={styles.primary}
        data-nav-default
        onClick={() => void controller.start()}
      >
        <Icon name="play" />
        Play
      </button>
    )
  } else {
    footer = (
      <button
        type="button"
        className={styles.primary}
        data-nav-default
        onClick={() => void controller.selectGame(tile.game.id)}
      >
        Try Again
      </button>
    )
  }

  return (
    <MenuView
      title={tile.game.title}
      subtitle="Gamer Pocket"
      actions={<HeaderActions onNavigate={onNavigate} />}
      footer={footer}
    >
      <div className={styles.tiles}>
        {game && (
          <Tile
            icon="save"
            label="Manage Save"
            onClick={() => {
              onNavigate('save')
            }}
          />
        )}
        <ContinueTile onNavigate={onNavigate} />
      </div>
      <p className={styles.hint}>
        {tile.game.title} · {tile.game.license}
      </p>
    </MenuView>
  )
}

function PauseMenu({ onNavigate }: { onNavigate: Navigate }) {
  const { controller } = usePlayerServices()
  const { game, sensor, printouts } = usePlayerState()
  const { camera } = useSettings()
  const cameraIndex = CAMERA_SOURCES.findIndex(({ value }) => value === camera)
  const nextCamera = CAMERA_SOURCES[(cameraIndex + 1) % CAMERA_SOURCES.length] ?? CAMERA_SOURCES[0]

  return (
    <MenuView
      title={game?.title ?? 'Paused'}
      subtitle="Paused"
      actions={<HeaderActions onNavigate={onNavigate} />}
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
        <Tile
          icon="save"
          label="Manage Save"
          onClick={() => {
            onNavigate('save')
          }}
        />
        <ContinueTile onNavigate={onNavigate} />
        {sensor === 'camera' && (
          // Which camera the cartridge sees is a control, not a setting.
          <Tile
            icon="camera"
            label="Camera"
            value={CAMERA_SOURCES[cameraIndex]?.label}
            onClick={() => {
              settingsStore.update({ camera: nextCamera.value })
            }}
          />
        )}
        {printouts > 0 && (
          <Tile
            icon="print"
            label="Printouts"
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

/** The tile's settings are its publisher's: changing them is for the app. */
function SettingsMenu({ onBack, onNavigate }: { onBack: () => void; onNavigate: Navigate }) {
  const { color, screenFilter, rumble } = useSettings()
  const rows = [
    ['Color', THEME_COLORS.find(({ value }) => value === color)?.label],
    ['Screen', SCREEN_FILTERS.find(({ value }) => value === screenFilter)?.label],
    ['Rumble', rumble ? 'On' : 'Off'],
  ] as const

  return (
    <MenuView title="Settings" onBack={onBack} actions={<MuteButton />}>
      <p className={styles.hint}>
        This tile plays with its publisher&apos;s settings. To choose your own, continue in Gamer
        Pocket: your game comes with you.
      </p>
      <dl className={styles.settingsList}>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        className={styles.primary}
        data-nav-default
        onClick={() => {
          onNavigate('continue')
        }}
      >
        <Icon name="openInNew" />
        Continue in Gamer Pocket
      </button>
    </MenuView>
  )
}

/**
 * Opens the app with the game and its save in the link (see handoff.ts).
 * It's a plain link, which tile hosts open in a new tab when clicked.
 */
function ContinueMenu({ onBack }: { onBack: () => void }) {
  const { controller } = usePlayerServices()
  const tile = tileConfig()
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    void controller.exportSave().then((save) => {
      if (current && save) setUrl(handoffUrl(tile.appUrl, save.data))
    })
    return () => {
      current = false
    }
  }, [controller, tile.appUrl])

  return (
    <MenuView
      title="Continue in Gamer Pocket"
      onBack={onBack}
      actions={<MuteButton />}
      footer={
        url ? (
          <a
            className={styles.primary}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            data-nav-default
          >
            <Icon name="openInNew" />
            Open Gamer Pocket
          </a>
        ) : (
          <p className={styles.hint}>Preparing…</p>
        )
      }
    >
      <p className={styles.hint}>
        Gamer Pocket is the full Game Boy player for your browser. Pick up {tile.game.title} right
        where you left off, keep your progress on your device, and choose your own colors, screen
        and controls.
      </p>
      <p className={styles.hint}>Progress in this tile isn&apos;t kept once you close it.</p>
    </MenuView>
  )
}
