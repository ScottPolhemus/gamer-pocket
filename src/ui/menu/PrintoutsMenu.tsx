import { useEffect, useRef, useState } from 'react'

import type { PrintoutRecord } from '../../player/GameLibrary.ts'
import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import styles from './Menu.module.css'
import { MenuView } from './MenuView.tsx'

function fileName({ gameTitle, printedAt }: PrintoutRecord): string {
  const date = new Date(printedAt)
  const stamp = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .concat([date.getHours(), date.getMinutes(), date.getSeconds()])
    .map((n) => String(n).padStart(2, '0'))
  const day = stamp.slice(0, 3).join('-')
  const time = stamp.slice(3).join('.')
  return `${gameTitle} printout ${day} ${time}.png`
}

/** Web Share with files: mobile browsers and some desktop ones. */
function canShareFiles(): boolean {
  return typeof (navigator.canShare as Navigator['canShare'] | undefined) === 'function'
}

/** Shares the image where the device can (phones), or downloads it. */
async function shareOrSave(printout: PrintoutRecord): Promise<void> {
  const file = new File([printout.image], fileName(printout), { type: 'image/png' })
  if (canShareFiles() && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `${printout.gameTitle} printout` })
    } catch (error) {
      // Cancelling the share sheet isn't an error worth reporting.
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error
    }
    return
  }
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.name
  anchor.click()
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 0)
}

function Printout({ printout, onDelete }: { printout: PrintoutRecord; onDelete: () => void }) {
  const imageRef = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const image = imageRef.current
    if (!image) return
    const url = URL.createObjectURL(printout.image)
    image.src = url
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [printout.image])

  const date = new Date(printout.printedAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const canShare = canShareFiles()

  return (
    <li className={styles.printout}>
      <img
        ref={imageRef}
        className={styles.paper}
        width={printout.width}
        height={printout.height}
        alt={`Printout from ${printout.gameTitle}`}
      />
      <p className={styles.caption}>
        {printout.gameTitle} · {date}
      </p>
      <div className={styles.buttonRow}>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            void shareOrSave(printout)
          }}
        >
          {canShare ? 'Share' : 'Save'}
        </button>
        <button type="button" className={styles.secondary} onClick={onDelete}>
          Delete
        </button>
      </div>
    </li>
  )
}

/** What the Game Boy Printer printed, newest first. */
export function PrintoutsMenu({ onBack }: { onBack: () => void }) {
  const { controller } = usePlayerServices()
  const { printouts: count } = usePlayerState()
  const [printouts, setPrintouts] = useState<PrintoutRecord[] | null>(null)

  // Reload whenever pages are added or removed.
  useEffect(() => {
    let current = true
    void controller.listPrintouts().then((list) => {
      if (current) setPrintouts(list)
    })
    return () => {
      current = false
    }
  }, [controller, count])

  return (
    <MenuView title="Printouts" onBack={onBack}>
      {printouts?.length === 0 && <p className={styles.caption}>Nothing printed yet.</p>}
      <ul className={styles.list}>
        {printouts?.map((printout) => (
          <Printout
            key={printout.id}
            printout={printout}
            onDelete={() => {
              if (window.confirm('Delete this printout?')) {
                void controller.deletePrintout(printout.id)
              }
            }}
          />
        ))}
      </ul>
    </MenuView>
  )
}
