import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import { FileButton } from './FileButton.tsx'
import styles from './Menu.module.css'
import type { MenuPage } from './AppMenu.tsx'
import { IconButton, MenuView, MuteButton } from './MenuView.tsx'

function download(data: Uint8Array<ArrayBuffer>, fileName: string): void {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 0)
}

export function SaveMenu({
  onBack,
  onNavigate,
}: {
  onBack: () => void
  onNavigate: (page: MenuPage) => void
}) {
  const { controller } = usePlayerServices()
  const { game, hasSaveRam } = usePlayerState()
  if (!game) return null

  return (
    <MenuView
      title={`${game.title}.sav`}
      subtitle="Battery save"
      onBack={onBack}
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
    >
      <p className={styles.hint}>
        Back up the game's battery save, or replace it with one from another device or emulator.
      </p>
      <FileButton
        label="Import Save File"
        accept=".sav"
        onFile={(file) => {
          if (!window.confirm('Replace current save file?')) return
          void file.arrayBuffer().then((buffer) => controller.importSaveRam(new Uint8Array(buffer)))
        }}
      />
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
        Export Save File
      </button>
    </MenuView>
  )
}
