import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

import { parseCartridgeHeader, sha256Hex, type CgbSupport } from '../emulator/cartridge.ts'

export interface GameRecord {
  /** SHA-256 of the ROM (hex): a content address, stable across devices. */
  id: string
  title: string
  fileName: string | null
  cgb: CgbSupport
  hasBattery: boolean
  size: number
  addedAt: number
}

export interface SaveRamRecord {
  gameId: string
  data: Uint8Array<ArrayBuffer>
  updatedAt: number
}

export interface SaveStateRecord {
  gameId: string
  /** Save states are core-specific; see EmulatorCore.id. */
  coreId: string
  state: Uint8Array<ArrayBuffer>
  /** PNG of the screen when the state was saved. */
  screenshot: Blob
  savedAt: number
}

interface LibrarySchema extends DBSchema {
  games: { key: string; value: GameRecord }
  roms: { key: string; value: Uint8Array<ArrayBuffer> }
  saveRam: { key: string; value: SaveRamRecord }
  saveStates: { key: string; value: SaveStateRecord }
}

export const DEFAULT_DATABASE_NAME = 'gamer-pocket-library'

/** Persistent storage (IndexedDB) for ROMs, battery saves and save states. */
export class GameLibrary {
  private readonly db: IDBPDatabase<LibrarySchema>

  /** `name` lets separate deployments (e.g. embeds) keep separate data. */
  static async open(name = DEFAULT_DATABASE_NAME): Promise<GameLibrary> {
    const db = await openDB<LibrarySchema>(name, 1, {
      upgrade(db) {
        db.createObjectStore('games', { keyPath: 'id' })
        db.createObjectStore('roms')
        db.createObjectStore('saveRam', { keyPath: 'gameId' })
        db.createObjectStore('saveStates', { keyPath: 'gameId' })
      },
    })
    return new GameLibrary(db)
  }

  private constructor(db: IDBPDatabase<LibrarySchema>) {
    this.db = db
  }

  async listGames(): Promise<GameRecord[]> {
    const games = await this.db.getAll('games')
    return games.sort((a, b) => a.title.localeCompare(b.title))
  }

  getGame(id: string): Promise<GameRecord | undefined> {
    return this.db.get('games', id)
  }

  /** Validates and stores a ROM; adding the same ROM twice is a no-op. */
  async addRom(rom: Uint8Array<ArrayBuffer>, fileName: string | null = null): Promise<GameRecord> {
    const info = parseCartridgeHeader(rom)
    const id = await sha256Hex(rom)
    const existing = await this.getGame(id)
    if (existing) return existing

    const record: GameRecord = {
      id,
      title: info.title || fileName?.replace(/\.[^.]+$/, '') || 'Untitled',
      fileName,
      cgb: info.cgb,
      hasBattery: info.hasBattery,
      size: rom.length,
      addedAt: Date.now(),
    }
    const tx = this.db.transaction(['games', 'roms'], 'readwrite')
    await Promise.all([
      tx.objectStore('roms').put(rom, id),
      tx.objectStore('games').put(record),
      tx.done,
    ])
    return record
  }

  getRom(id: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    return this.db.get('roms', id)
  }

  async getSaveRam(gameId: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    return (await this.db.get('saveRam', gameId))?.data
  }

  async putSaveRam(gameId: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.db.put('saveRam', { gameId, data, updatedAt: Date.now() })
  }

  getSaveState(gameId: string): Promise<SaveStateRecord | undefined> {
    return this.db.get('saveStates', gameId)
  }

  async putSaveState(record: SaveStateRecord): Promise<void> {
    await this.db.put('saveStates', record)
  }

  async hasSaveState(gameId: string): Promise<boolean> {
    return (await this.db.getKey('saveStates', gameId)) !== undefined
  }

  close(): void {
    this.db.close()
  }
}
