import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import type { MenuPage } from './AppMenu.tsx'
import { FileButton } from './FileButton.tsx'
import styles from './Menu.module.css'
import { IconButton, MenuView, MuteButton } from './MenuView.tsx'

/** A colour per game for its cartridge chip, stable across visits. */
function cartridgeHue(id: string): number {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 360
  return hash
}

/** The game library, shown when no game is running or paused. */
export function LibraryMenu({
  onNavigate,
  onReturnToGame,
}: {
  onNavigate: (page: MenuPage) => void
  /** Back to the pause screen of the game played last. */
  onReturnToGame: () => void
}) {
  const { controller } = usePlayerServices()
  const { status, games, game, lastPlayed, hasSaveState, printouts } = usePlayerState()

  const actions = (
    <>
      {printouts > 0 && (
        <IconButton
          icon="print"
          label={`Printouts (${String(printouts)})`}
          opens="printouts"
          onClick={() => {
            onNavigate('printouts')
          }}
        />
      )}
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
  )

  let footer = null
  if (status === 'loading') {
    footer = <p className={styles.hint}>Loading…</p>
  } else if (status === 'ready') {
    const start = (
      <button
        type="button"
        className={hasSaveState ? styles.secondary : styles.primary}
        onClick={() => void controller.start()}
      >
        {hasSaveState ? 'Start Over' : 'Start'}
      </button>
    )
    footer = hasSaveState ? (
      <>
        <button type="button" className={styles.primary} onClick={() => void controller.resume()}>
          Resume
        </button>
        {start}
      </>
    ) : (
      start
    )
  }

  return (
    <MenuView
      title="Games"
      onBack={lastPlayed ? onReturnToGame : undefined}
      actions={actions}
      footer={footer}
    >
      {games.length > 0 && (
        <ul className={styles.list}>
          {games.map(({ id, title }) => (
            <li key={id}>
              <button
                type="button"
                className={styles.row}
                aria-current={id === game?.id || undefined}
                onClick={() => {
                  if (id !== game?.id) void controller.selectGame(id)
                }}
              >
                <span
                  className={styles.cartridge}
                  style={{ backgroundColor: `hsl(${String(cartridgeHue(id))} 60% 70%)` }}
                />
                <span className={styles.rowLabel}>{title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <FileButton
        label="Add ROM File"
        accept=".gb,.gbc"
        className={styles.addButton}
        onFile={(file) => void controller.addRomFile(file)}
      />
    </MenuView>
  )
}
