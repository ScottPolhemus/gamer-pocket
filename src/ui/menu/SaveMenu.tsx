import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import { FileButton } from './FileButton.tsx'
import styles from './Menu.module.css'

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

export function SaveMenu() {
  const { controller } = usePlayerServices()
  const { game, hasSaveRam } = usePlayerState()
  if (!game) return null

  return (
    <>
      <h2 className={styles.title}>{game.title}.sav</h2>
      <div className={styles.group}>
        <FileButton
          label="Import Save File"
          accept=".sav"
          onFile={(file) => {
            if (!window.confirm('Replace current save file?')) return
            void file
              .arrayBuffer()
              .then((buffer) => controller.importSaveRam(new Uint8Array(buffer)))
          }}
        />
        <button
          type="button"
          className={styles.button}
          disabled={!hasSaveRam}
          onClick={() => {
            void controller.exportSaveRam().then((save) => {
              if (save) download(save.data, save.fileName)
            })
          }}
        >
          Export Save File
        </button>
      </div>
    </>
  )
}
