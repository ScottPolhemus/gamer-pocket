import type { ReactNode } from 'react'

import { SAVE_FILE_EXTENSION } from '../../player/saveFile.ts'
import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import { download } from './download.ts'
import { FileButton } from './FileButton.tsx'
import styles from './Menu.module.css'
import { IconButton, MenuView, MuteButton } from './MenuView.tsx'

/**
 * The selected game's save: a full save file (the battery save and the
 * saved game, to carry on elsewhere: the app or a web tile) or just the
 * battery save (`.sav`, which other emulators read).
 */
export function SaveMenu({
  onBack,
  onSettings,
  onImported,
  note,
}: {
  onBack: () => void
  onSettings: () => void
  /** After a save is imported (the game is paused or playing it). */
  onImported: () => void
  /** Shown above the buttons. */
  note?: ReactNode
}) {
  const { controller } = usePlayerServices()
  const { game, hasSaveRam, hasSaveState } = usePlayerState()
  if (!game) return null

  return (
    <MenuView
      title={game.title}
      subtitle="Save data"
      onBack={onBack}
      actions={
        <>
          <IconButton icon="settings" label="Settings" onClick={onSettings} />
          <MuteButton />
        </>
      }
    >
      <p className={styles.hint}>
        {note ??
          'Back up the game, or carry on from a save made on another device, a web tile or another emulator.'}
      </p>
      <FileButton
        label="Import Save File"
        accept={`${SAVE_FILE_EXTENSION},.sav`}
        onFile={(file) => {
          if (!window.confirm('Replace current save?')) return
          void file
            .arrayBuffer()
            .then((buffer) => controller.importSaveFile(new Uint8Array(buffer)))
            .then(onImported)
        }}
      />
      <button
        type="button"
        className={styles.secondary}
        disabled={!hasSaveRam && !hasSaveState}
        onClick={() => {
          void controller.exportSave().then((save) => {
            if (save) download(save.data, save.fileName)
          })
        }}
      >
        Export Save File
      </button>
      <button
        type="button"
        className={styles.secondary}
        disabled={!hasSaveRam}
        onClick={() => {
          void controller.exportSaveRam().then((save) => {
            if (save) download(save.data, save.fileName)
          })
        }}
      >
        Export Battery Save (.sav)
      </button>
    </MenuView>
  )
}
