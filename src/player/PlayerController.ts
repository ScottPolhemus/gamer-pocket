import {
  InvalidRomError,
  parseCartridgeHeader,
  sha256Hex,
  type CartridgeSensor,
} from '../emulator/cartridge.ts'
import type { EmulatorHost } from '../emulator/EmulatorHost.ts'
import {
  ACCESSORY_CORE,
  CORES,
  DEFAULT_CORE,
  isCoreId,
  supportsAccessories,
  type CoreId,
} from '../emulator/types.ts'
import { blobSha256, fetchBlob } from './atproto.ts'
import { BUILT_IN_GAMES, type CatalogEntry } from './catalog.ts'
import type { GameLibrary, PrintoutRecord } from './GameLibrary.ts'
import { PrinterTray } from './PrinterTray.ts'
import {
  decodeSaveFile,
  encodeSaveFile,
  InvalidSaveError,
  isSaveFile,
  SAVE_FILE_EXTENSION,
  type RomSource,
  type SaveBundle,
} from './saveFile.ts'

/**
 * - idle: no game selected (start menu)
 * - loading: fetching a game
 * - ready: a game is selected but not started (start menu with Start/Resume)
 * - running: playing
 * - paused: pause menu; either the live session or a saved state restored
 *   from a previous visit (the screen shows its screenshot)
 */
export type PlayerStatus = 'idle' | 'loading' | 'ready' | 'running' | 'paused'

export interface GameOption {
  id: string
  title: string
}

export interface PlayerState {
  status: PlayerStatus
  /** Games in the library plus built-in games not yet downloaded. */
  games: readonly GameOption[]
  game: GameOption | null
  /** The game played most recently, whose pause screen the library can return to. */
  lastPlayed: GameOption | null
  /** The selected game has a saved state (from pausing or leaving the page). */
  hasSaveState: boolean
  /** The selected game has battery save data. */
  hasSaveRam: boolean
  /** A sensor in the selected game's cartridge (tilt or camera). */
  sensor: CartridgeSensor | null
  error: string | null
  /** A brief message shown over the screen, even while playing. */
  notice: string | null
  /** Pages printed on the Game Boy Printer, kept in the library. */
  printouts: number
}

/** The parts of EmulatorHost the controller uses (a seam for tests). */
export type EmulatorDriver = Pick<
  EmulatorHost,
  | 'setEventHandlers'
  | 'load'
  | 'run'
  | 'stop'
  | 'snapshot'
  | 'showImage'
  | 'unload'
  | 'setButtons'
  | 'setVolume'
  | 'setFrameBlending'
>

/** Feeds the device's sensors to cartridges that have them. */
export interface SensorDriver {
  /**
   * Asks for access to the sensor where the browser requires it. Called
   * while handling the user gesture that starts or resumes the game.
   */
  requestPermission(sensor: CartridgeSensor): void
  /** Starts feeding `sensor` to the emulator; null stops all sensors. */
  activate(sensor: CartridgeSensor | null): void
}

/** Shakes the player's hands when a rumble cartridge runs its motor. */
export interface RumbleDriver {
  /** From 0 (stopped) to 1 (full strength). */
  set(strength: number): void
}

export interface PlayerControllerOptions {
  emulator: EmulatorDriver
  sensors?: SensorDriver
  rumble?: RumbleDriver
  library: GameLibrary
  /** Remembers the last game played. Defaults to localStorage. */
  storage?: Storage
  catalog?: readonly CatalogEntry[]
  /** Base URL for relative catalog URLs. */
  baseUrl?: string
  /**
   * The core to start games on. Saved games resume on the core that saved
   * them; games with sensor cartridges need a core with accessory support.
   */
  core?: () => CoreId
  /** The cores this build can run (a web tile has only SameBoy). Defaults to all. */
  cores?: readonly CoreId[]
  /** Where a game's ROM can be downloaded, for continuing it elsewhere (web tiles). */
  romSource?: (gameId: string) => RomSource | null
  /** Downloads a ROM from where a save file says it's published. */
  fetchRom?: (source: RomSource) => Promise<Uint8Array<ArrayBuffer>>
}

/** Remembers the last game played (in the controller's storage). */
export const LAST_GAME_KEY = 'gamer-pocket:last-game'
const NOTICE_MS = 4000
/** While a game runs, it's saved after this long without a save. */
const AUTOSAVE_MS = 15_000

const INITIAL_STATE: PlayerState = {
  status: 'idle',
  games: [],
  game: null,
  lastPlayed: null,
  hasSaveState: false,
  hasSaveRam: false,
  sensor: null,
  error: null,
  notice: null,
  printouts: 0,
}

function errorMessage(error: unknown): string {
  if (error instanceof InvalidRomError) return "That file isn't a Game Boy ROM."
  if (error instanceof InvalidSaveError) return error.message
  return error instanceof Error ? error.message : String(error)
}

/**
 * Orchestrates the emulator, the game library and the page lifecycle.
 * UI-framework agnostic: subscribe() + getState() fit React's
 * useSyncExternalStore. Actions run one at a time, in call order.
 */
export class PlayerController {
  private readonly emulator: EmulatorDriver
  private readonly library: GameLibrary
  private readonly storage: Storage
  private readonly catalog: readonly CatalogEntry[]
  private readonly baseUrl: string
  private readonly core: () => CoreId
  private readonly cores: readonly CoreId[]
  private readonly romSource: (gameId: string) => RomSource | null
  private readonly fetchRom: (source: RomSource) => Promise<Uint8Array<ArrayBuffer>>
  private readonly sensors: SensorDriver | null
  private readonly printer: PrinterTray

  private state: PlayerState = INITIAL_STATE
  private readonly listeners = new Set<() => void>()
  private queue: Promise<unknown> = Promise.resolve()

  /** ROM of the selected game. */
  private rom: Uint8Array<ArrayBuffer> | null = null
  /** Game whose session is loaded in the emulator (receives its SRAM). */
  private liveGameId: string | null = null
  /** Latest joypad input, applied whenever play (re)starts. */
  private buttons = 0
  /** Running, but suspended because the page is hidden. */
  private suspended = false
  /** Battery RAM writes in flight; awaited before reading SRAM back. */
  private saveRamWrites: Promise<void> = Promise.resolve()
  /** Saves being written; leaving the page asks first while there are any. */
  private savesInFlight = 0
  /** The window whose lifecycle is followed (see connectLifecycle). */
  private page: Window | null = null
  /** The sensor currently fed to the emulator. */
  private activeSensor: CartridgeSensor | null = null
  private noticeTimer: ReturnType<typeof setTimeout> | undefined
  private autosaveTimer: ReturnType<typeof setTimeout> | undefined

  constructor(options: PlayerControllerOptions) {
    this.emulator = options.emulator
    this.library = options.library
    this.storage = options.storage ?? localStorage
    this.catalog = options.catalog ?? BUILT_IN_GAMES
    this.baseUrl = options.baseUrl ?? document.baseURI
    this.core = options.core ?? (() => DEFAULT_CORE)
    this.cores = options.cores ?? CORES.map(({ id }) => id)
    this.romSource = options.romSource ?? (() => null)
    this.fetchRom = options.fetchRom ?? (({ did, cid }) => fetchBlob(did, cid))
    this.sensors = options.sensors ?? null
    this.printer = new PrinterTray({
      library: this.library,
      onPrinting: () => {
        this.showNotice('Printing…')
      },
      onPrintout: () => {
        this.setState({ printouts: this.state.printouts + 1 })
        this.showNotice('Printed! Find it in Printouts')
      },
    })

    this.emulator.setEventHandlers({
      onSaveRam: (data) => {
        this.handleSaveRam(data)
      },
      onRumble: (strength) => {
        options.rumble?.set(strength)
      },
      onPrint: (strip) => {
        // Printing belongs to the live session (the selected game).
        const { game } = this.state
        if (game?.id === this.liveGameId) this.printer.add(strip, game)
      },
      onCrash: (message) => {
        this.liveGameId = null
        this.setState({ status: 'paused', error: message })
      },
    })
  }

  // --- State ---------------------------------------------------------------

  getState = (): PlayerState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private setState(patch: Partial<PlayerState>): void {
    this.state = { ...this.state, ...patch }
    this.syncSensors()
    for (const listener of this.listeners) listener()
  }

  // --- Actions -------------------------------------------------------------

  /** Loads the library and restores the last session's pause screen. */
  init(): Promise<void> {
    return this.action(async () => {
      await this.refreshGames()
      this.setState({ printouts: await this.library.countPrintouts() })
      const lastGameId = this.storage.getItem(LAST_GAME_KEY)
      if (lastGameId) await this.restoreSaved(lastGameId)
    })
  }

  /** Goes back from the start menu to the most recently played game's pause screen. */
  returnToLastGame(): Promise<void> {
    return this.action(async () => {
      const { lastPlayed } = this.state
      if (!lastPlayed) return
      await this.closeSession()
      if (!(await this.restoreSaved(lastPlayed.id))) this.setState({ lastPlayed: null })
    })
  }

  selectGame(id: string | null): Promise<void> {
    return this.action(async () => {
      await this.closeSession()
      if (!id) {
        this.setRom(null)
        this.setState({ status: 'idle', game: null, hasSaveState: false, hasSaveRam: false })
        return
      }
      await this.loadGame(id)
    })
  }

  /** Adds a ROM file to the library and selects it. */
  async addRomFile(file: File): Promise<void> {
    const id = await this.action(async () => {
      const rom = new Uint8Array(await file.arrayBuffer())
      const game = await this.library.addRom(rom, file.name)
      await this.refreshGames()
      return game.id
    })
    if (id) await this.selectGame(id)
  }

  /** Starts the selected game from power-on (battery saves are kept). */
  start(): Promise<void> {
    this.requestSensorPermission()
    return this.action(async () => {
      const { id } = this.requireGame()
      const rom = this.requireRom()
      const saveRam = await this.readSaveRam(id)
      await this.printer.flush()
      await this.emulator.load({ core: this.newSessionCore(), rom, saveRam })
      this.liveGameId = id
      await this.play()
    })
  }

  /** Continues the live session, or restores the saved state. */
  resume(): Promise<void> {
    this.requestSensorPermission()
    return this.action(async () => {
      if (this.state.status === 'paused' && this.liveGameId) {
        await this.play()
        return
      }

      const { id } = this.requireGame()
      const rom = this.requireRom()
      const [saved, saveRam] = await Promise.all([
        this.library.getSaveState(id),
        this.readSaveRam(id),
      ])
      // A state can only be restored by the core that saved it.
      const restorable = saved && this.canRestore(saved.coreId) ? saved : undefined
      const core = restorable ? (restorable.coreId as CoreId) : this.newSessionCore()
      await this.printer.flush()
      try {
        await this.emulator.load({ core, rom, saveRam, state: restorable?.state })
      } catch (error) {
        // e.g. a state saved by an older, incompatible version of the core.
        await this.emulator.load({ core: this.newSessionCore(), rom, saveRam })
        this.setState({ error: `Couldn't restore the saved game (${errorMessage(error)}).` })
      }
      this.liveGameId = id
      await this.play()
    })
  }

  /**
   * Pauses, saving a state to resume from later. The game shows as paused
   * (and its menu appears) once the state is stored, a few milliseconds
   * later, so leaving the page from the pause menu never loses it.
   */
  pause(): Promise<void> {
    return this.action(async () => {
      if (this.state.status !== 'running') return
      this.emulator.setButtons(0)
      await this.emulator.stop()
      try {
        await this.saveSnapshot()
      } finally {
        this.setState({ status: 'paused' })
      }
    })
  }

  /** Power-cycles the current game (battery saves are kept). */
  restart(): Promise<void> {
    return this.start()
  }

  /** Leaves the current game for the start menu. */
  changeGame(): Promise<void> {
    return this.action(async () => {
      if (this.state.status === 'running') {
        await this.emulator.stop()
        await this.saveSnapshot()
      }
      await this.closeSession()
      await this.emulator.showImage(null)
      this.setRom(null)
      this.setState({ status: 'idle', game: null, hasSaveState: false, hasSaveRam: false })
    })
  }

  /** The current game's battery save, for download. */
  async exportSaveRam(): Promise<{ data: Uint8Array<ArrayBuffer>; fileName: string } | null> {
    return this.enqueue(async () => {
      const game = this.state.game
      if (!game) return null
      const data = await this.readSaveRam(game.id)
      return data ? { data, fileName: `${game.title}.sav` } : null
    })
  }

  /** Replaces the current game's battery save, then restarts it. */
  async importSaveRam(data: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.action(async () => {
      const { id } = this.requireGame()
      await this.saveRamWrites
      await this.library.putSaveRam(id, data)
      this.setState({ hasSaveRam: true })
    })
    await this.restart()
  }

  /**
   * The selected game's full save (its battery save and saved state, in
   * one file), for download or to continue the game elsewhere.
   */
  async exportSave(): Promise<{ data: Uint8Array<ArrayBuffer>; fileName: string } | null> {
    return this.enqueue(async () => {
      const game = this.state.game
      if (!game) return null
      const [saveRam, saved] = await Promise.all([
        this.readSaveRam(game.id),
        this.library.getSaveState(game.id),
      ])
      const bundle: SaveBundle = {
        gameId: game.id,
        title: game.title,
        saveRam: saveRam ?? null,
        state: saved
          ? {
              coreId: saved.coreId,
              data: saved.state,
              screenshot: new Uint8Array(await saved.screenshot.arrayBuffer()),
              savedAt: saved.savedAt,
            }
          : null,
        rom: this.romSource(game.id),
      }
      return { data: await encodeSaveFile(bundle), fileName: `${game.title}${SAVE_FILE_EXTENSION}` }
    })
  }

  /**
   * Replaces the selected game's save with a file: a full save (which
   * resumes where it was saved) or a battery save (`.sav`, which restarts
   * the game).
   */
  async importSaveFile(data: Uint8Array<ArrayBuffer>): Promise<void> {
    if (!isSaveFile(data)) {
      await this.importSaveRam(data)
      return
    }
    const resumable = await this.action(async () => {
      const bundle = await decodeSaveFile(data)
      const { id, title } = this.requireGame()
      if (bundle.gameId !== id) {
        throw new InvalidSaveError(`That save is for ${bundle.title}, not ${title}.`)
      }
      return this.applySave(bundle)
    })
    if (resumable === false) await this.restart()
  }

  /**
   * Opens a game where a web tile left off (see handoff.ts): adds its ROM
   * to the library (downloading it from where the tile was published) and
   * its save, then shows its pause screen. `confirmReplace` is asked
   * before replacing a save the game already has here.
   */
  continueFrom(
    data: Uint8Array<ArrayBuffer>,
    confirmReplace: (title: string) => boolean,
  ): Promise<void> {
    return this.action(async () => {
      const bundle = await decodeSaveFile(data)
      const { gameId, title } = bundle
      const [hasSaveState, saveRam] = await Promise.all([
        this.library.hasSaveState(gameId),
        this.library.getSaveRam(gameId),
      ])
      const replaces = (hasSaveState || !!saveRam) && (!!bundle.state || !!bundle.saveRam)
      if (replaces && !confirmReplace(title)) return

      await this.closeSession()
      this.setRom(null)
      this.setState({ status: 'loading', game: { id: gameId, title }, error: null })
      if (!(await this.library.getRom(gameId))) await this.obtainRom(bundle)
      await this.refreshGames()
      if (await this.applySave(bundle)) {
        this.showNotice(`Continuing ${title} where you left off`)
      } else {
        await this.loadGame(gameId)
      }
    })
  }

  dismissError(): void {
    this.setState({ error: null })
  }

  /** Printouts from the Game Boy Printer, newest first. */
  listPrintouts(): Promise<PrintoutRecord[]> {
    return this.library.listPrintouts()
  }

  async deletePrintout(id: number): Promise<void> {
    await this.library.deletePrintout(id)
    this.setState({ printouts: await this.library.countPrintouts() })
  }

  /** Shows a brief message over the screen. */
  showNotice(notice: string): void {
    clearTimeout(this.noticeTimer)
    this.setState({ notice })
    this.noticeTimer = setTimeout(() => {
      this.setState({ notice: null })
    }, NOTICE_MS)
  }

  /** Joypad input; applied immediately rather than queued. */
  setButtons(mask: number): void {
    this.buttons = mask
    this.emulator.setButtons(this.state.status === 'running' ? mask : 0)
  }

  setVolume(volume: number): void {
    this.emulator.setVolume(volume)
  }

  /** On cores that support it (see EmulatorCore.setFrameBlending). */
  setFrameBlending(enabled: boolean): void {
    this.emulator.setFrameBlending(enabled)
  }

  // --- Page lifecycle -----------------------------------------------------

  /** Saves on blur and suspends while hidden. Returns a cleanup function. */
  connectLifecycle(target: Window = window): () => void {
    const doc = target.document
    const onHide = () => {
      if (this.state.status !== 'running' || this.suspended) return
      this.suspended = true
      this.syncSensors()
      void this.enqueue(async () => {
        await this.emulator.stop()
        await this.saveSnapshot()
        await this.printer.flush()
      })
    }
    const onShow = () => {
      if (!this.suspended) return
      this.suspended = false
      this.syncSensors()
      void this.enqueue(async () => {
        if (this.state.status === 'running') await this.emulator.run()
      })
    }
    const onVisibilityChange = () => {
      if (doc.visibilityState === 'hidden') onHide()
      else onShow()
    }
    const onBlur = () => {
      if (this.state.status !== 'running' || this.suspended) return
      void this.enqueue(() => this.saveSnapshot())
    }

    doc.addEventListener('visibilitychange', onVisibilityChange)
    target.addEventListener('pagehide', onHide)
    target.addEventListener('pageshow', onShow)
    target.addEventListener('blur', onBlur)
    this.page = target
    this.updateLeaveGuard()
    return () => {
      target.removeEventListener('beforeunload', this.onBeforeUnload)
      this.page = null
      doc.removeEventListener('visibilitychange', onVisibilityChange)
      target.removeEventListener('pagehide', onHide)
      target.removeEventListener('pageshow', onShow)
      target.removeEventListener('blur', onBlur)
    }
  }

  // --- Internals -----------------------------------------------------------

  private enqueue<T>(op: () => Promise<T>): Promise<T> {
    const result = this.queue.then(op)
    this.queue = result.catch(() => undefined)
    return result
  }

  /** Runs an action in the queue, reporting failures in `state.error`. */
  private action<T>(op: () => Promise<T>): Promise<T | undefined> {
    return this.enqueue(async () => {
      if (this.state.error) this.setState({ error: null })
      try {
        return await op()
      } catch (error) {
        console.error(error)
        const { status, game } = this.state
        this.setState({
          error: errorMessage(error),
          status: status === 'loading' ? (game && this.rom ? 'ready' : 'idle') : status,
          ...(status === 'loading' && !this.rom ? { game: null } : {}),
        })
        return undefined
      }
    })
  }

  /** Whether this build can restore a state saved by `coreId`. */
  private canRestore(coreId: string): boolean {
    return isCoreId(coreId) && this.cores.includes(coreId)
  }

  /** Selects a game (downloading built-in games), ready to start. */
  private async loadGame(id: string): Promise<void> {
    const option = this.state.games.find((g) => g.id === id) ?? { id, title: '…' }
    this.setState({ status: 'loading', game: option, error: null })
    this.setRom((await this.library.getRom(id)) ?? (await this.downloadCatalogGame(id)))
    await this.refreshGames()
    const [hasSaveState, saveRam] = await Promise.all([
      this.library.hasSaveState(id),
      this.library.getSaveRam(id),
    ])
    this.setState({ status: 'ready', hasSaveState, hasSaveRam: !!saveRam })
  }

  /**
   * Stores a full save as the game's own, replacing what it had. If the
   * save has a state this build can restore, the game's pause screen shows
   * it and true is returned; otherwise only the battery save is kept.
   */
  private async applySave(bundle: SaveBundle): Promise<boolean> {
    const id = bundle.gameId
    // Nothing to replace the game's own save with (e.g. a tile never played).
    if (!bundle.saveRam && !bundle.state) return false
    await this.closeSession()
    await this.saveRamWrites
    if (bundle.saveRam) await this.library.putSaveRam(id, bundle.saveRam)
    const { state } = bundle
    if (state && this.canRestore(state.coreId)) {
      await this.library.putSaveState({
        gameId: id,
        coreId: state.coreId,
        state: state.data,
        screenshot: new Blob([state.screenshot], { type: 'image/png' }),
        savedAt: state.savedAt,
      })
      if (await this.restoreSaved(id)) return true
    }
    // An older state would restore over the imported battery save.
    await this.library.deleteSaveState(id)
    if (state) this.showNotice('The saved game needs another emulator; its battery save was kept.')
    if (this.state.game?.id === id) {
      this.setState({ hasSaveState: false, hasSaveRam: !!bundle.saveRam || this.state.hasSaveRam })
    }
    return false
  }

  /** Adds a save file's game to the library: built in, or downloaded from where it's published. */
  private async obtainRom(bundle: SaveBundle): Promise<void> {
    if (this.catalog.some((g) => g.id === bundle.gameId)) {
      await this.downloadCatalogGame(bundle.gameId)
      return
    }
    const source = bundle.rom
    if (!source || blobSha256(source.cid) !== bundle.gameId) {
      throw new Error(`Add ${bundle.title}'s ROM file to the library, then import the save.`)
    }
    let rom: Uint8Array<ArrayBuffer>
    try {
      rom = await this.fetchRom(source)
    } catch (error) {
      throw new Error(`Couldn't download ${bundle.title} (${errorMessage(error)}).`, {
        cause: error,
      })
    }
    if ((await sha256Hex(rom)) !== bundle.gameId) throw new Error('Download was corrupted')
    await this.library.addRom(rom, null, bundle.title)
  }

  private async play(): Promise<void> {
    this.emulator.setButtons(this.buttons)
    await this.emulator.run()
    const { game } = this.state
    if (game) this.storage.setItem(LAST_GAME_KEY, game.id)
    this.suspended = false
    this.setState({ status: 'running', lastPlayed: game })
    this.scheduleAutosave()
  }

  /**
   * Saves the running game every so often (AUTOSAVE_MS after its last
   * save), so closing the page or a crash loses little. The pause, blur
   * and hide saves cover most exits, but a browser doesn't wait for a save
   * started as the page closes.
   */
  private scheduleAutosave(): void {
    clearTimeout(this.autosaveTimer)
    if (this.state.status !== 'running') return
    this.autosaveTimer = setTimeout(() => {
      // While hidden, the game is stopped (and was saved as it hid).
      if (this.suspended) {
        this.scheduleAutosave()
        return
      }
      this.enqueue(async () => {
        if (this.state.status === 'running' && !this.suspended) await this.saveSnapshot()
      }).catch((error: unknown) => {
        console.error('Autosave failed', error)
        this.scheduleAutosave()
      })
    }, AUTOSAVE_MS)
  }

  /** Sensors run only while the game is on screen and running. */
  private syncSensors(): void {
    const { status, sensor } = this.state
    const active = status === 'running' && !this.suspended ? sensor : null
    if (active === this.activeSensor) return
    this.activeSensor = active
    this.sensors?.activate(active)
  }

  /** Called synchronously from actions that may start play (user gestures). */
  private requestSensorPermission(): void {
    const { sensor } = this.state
    if (sensor) this.sensors?.requestPermission(sensor)
  }

  private setRom(rom: Uint8Array<ArrayBuffer> | null): void {
    this.rom = rom
    this.setState({ sensor: rom ? parseCartridgeHeader(rom).sensor : null })
  }

  /** The core for a fresh session of the selected game. */
  private newSessionCore(): CoreId {
    const core = this.core()
    return this.state.sensor && !supportsAccessories(core) ? ACCESSORY_CORE : core
  }

  private async saveSnapshot(): Promise<void> {
    const gameId = this.liveGameId
    if (!gameId) return
    await this.whileSaving(async () => {
      const { coreId, state, screenshot } = await this.emulator.snapshot()
      await this.library.putSaveState({ gameId, coreId, state, screenshot, savedAt: Date.now() })
    })
    if (this.state.game?.id === gameId) this.setState({ hasSaveState: true })
    // The next autosave is due a full interval after this save.
    this.scheduleAutosave()
  }

  /**
   * Runs a save. Browsers don't wait for unfinished work when a page is
   * closed or reloaded, so until it's stored, leaving asks first: the
   * browser's "Leave site?" prompt. Saves take milliseconds, so this is
   * rarely seen. (The listener is only added while saving, as it can keep
   * some browsers from caching the page for Back/Forward.)
   */
  private async whileSaving<T>(save: () => Promise<T>): Promise<T> {
    this.savesInFlight++
    this.updateLeaveGuard()
    try {
      return await save()
    } finally {
      this.savesInFlight--
      this.updateLeaveGuard()
    }
  }

  private updateLeaveGuard(): void {
    if (!this.page) return
    if (this.savesInFlight > 0) this.page.addEventListener('beforeunload', this.onBeforeUnload)
    else this.page.removeEventListener('beforeunload', this.onBeforeUnload)
  }

  private readonly onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (this.savesInFlight === 0) return
    event.preventDefault()
  }

  /**
   * Shows a game's pause screen from its saved state, without loading it
   * (resuming does). False if the game or its saved state is gone.
   */
  private async restoreSaved(id: string): Promise<boolean> {
    const [game, saved, rom] = await Promise.all([
      this.library.getGame(id),
      this.library.getSaveState(id),
      this.library.getRom(id),
    ])
    if (!game || !saved || !rom) return false

    const option = { id: game.id, title: game.title }
    this.setRom(rom)
    await this.emulator.showImage(saved.screenshot)
    this.setState({
      status: 'paused',
      game: option,
      lastPlayed: option,
      error: null,
      hasSaveState: true,
      hasSaveRam: !!(await this.library.getSaveRam(game.id)),
    })
    return true
  }

  /** Unloads the live session (flushing its battery save). */
  private async closeSession(): Promise<void> {
    if (!this.liveGameId) return
    await this.emulator.unload()
    this.liveGameId = null
    await this.printer.flush()
  }

  private handleSaveRam(data: Uint8Array<ArrayBuffer>): void {
    const gameId = this.liveGameId
    if (!gameId || !data.length) return
    this.saveRamWrites = this.saveRamWrites
      .then(() => this.whileSaving(() => this.library.putSaveRam(gameId, data)))
      .then(() => {
        if (this.state.game?.id === gameId) this.setState({ hasSaveRam: true })
      })
      .catch((error: unknown) => {
        console.error('Failed to store save data', error)
      })
  }

  private async readSaveRam(gameId: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    await this.saveRamWrites
    return this.library.getSaveRam(gameId)
  }

  private async refreshGames(): Promise<void> {
    const library = await this.library.listGames()
    const ids = new Set(library.map((g) => g.id))
    const games = [
      ...library.map(({ id, title }) => ({ id, title })),
      ...this.catalog.filter((g) => !ids.has(g.id)).map(({ id, title }) => ({ id, title })),
    ].sort((a, b) => a.title.localeCompare(b.title))
    this.setState({ games })
  }

  private async downloadCatalogGame(id: string): Promise<Uint8Array<ArrayBuffer>> {
    const entry = this.catalog.find((g) => g.id === id)
    if (!entry) throw new Error('Game not found')
    const response = await fetch(new URL(entry.url, this.baseUrl))
    if (!response.ok) throw new Error(`Download failed (${response.status})`)
    const rom = new Uint8Array(await response.arrayBuffer())
    if ((await sha256Hex(rom)) !== entry.id) throw new Error('Download was corrupted')
    await this.library.addRom(rom, null, entry.title)
    return rom
  }

  private requireGame(): GameOption {
    if (!this.state.game) throw new Error('No game selected')
    return this.state.game
  }

  private requireRom(): Uint8Array<ArrayBuffer> {
    if (!this.rom) throw new Error('No game selected')
    return this.rom
  }
}
