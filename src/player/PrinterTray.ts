import type { PrintedStrip } from '../emulator/types.ts'
import type { GameLibrary, PrintoutRecord } from './GameLibrary.ts'
import { encodePng, joinStrips, type Page } from './paper.ts'

/** A page with no new strip for this long is finished (some games never feed). */
const IDLE_MS = 10_000

export interface PrinterTrayOptions {
  library: Pick<GameLibrary, 'addPrintout'>
  /** A page started printing. */
  onPrinting?: () => void
  /** A page was finished and stored. */
  onPrintout?: (printout: PrintoutRecord) => void
  encode?: (page: Page) => Promise<Blob>
  idleMs?: number
}

interface Game {
  id: string
  title: string
}

/**
 * Collects what the Game Boy Printer prints into pages and stores them in
 * the library. A page ends when the game feeds paper after printing (a
 * bottom margin, as when tearing it off), when nothing more is printed for a
 * while, or when the game is closed.
 */
export class PrinterTray {
  private readonly options: PrinterTrayOptions
  private strips: PrintedStrip[] = []
  private game: Game | null = null
  private idleTimer: ReturnType<typeof setTimeout> | undefined
  /** Pages being encoded and stored, in order. */
  private writes: Promise<void> = Promise.resolve()

  constructor(options: PrinterTrayOptions) {
    this.options = options
  }

  add(strip: PrintedStrip, game: Game): void {
    if (this.game && this.game.id !== game.id) void this.flush()
    if (!this.strips.length && strip.height > 0) this.options.onPrinting?.()
    this.game = game
    this.strips.push(strip)

    clearTimeout(this.idleTimer)
    if (strip.bottomMargin > 0) {
      void this.flush()
      return
    }
    this.idleTimer = setTimeout(() => {
      void this.flush()
    }, this.options.idleMs ?? IDLE_MS)
  }

  /** Finishes the page being printed, if any; resolves once pages are stored. */
  flush(): Promise<void> {
    clearTimeout(this.idleTimer)
    const { strips, game } = this
    this.strips = []
    this.game = null
    const page = joinStrips(strips)
    if (page && game) this.writes = this.writes.then(() => this.store(page, game))
    return this.writes
  }

  private async store(page: Page, game: Game): Promise<void> {
    try {
      const image = await (this.options.encode ?? encodePng)(page)
      const printout = await this.options.library.addPrintout({
        gameId: game.id,
        gameTitle: game.title,
        image,
        width: page.width,
        height: page.height,
        printedAt: Date.now(),
      })
      this.options.onPrintout?.(printout)
    } catch (error) {
      console.error('Failed to store a printout', error)
    }
  }
}
