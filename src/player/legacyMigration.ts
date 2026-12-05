import { openDB } from 'idb'

import type { GameLibrary } from './GameLibrary.ts'

/** IndexedDB database written by the prototype (via localforage). */
const LEGACY_DATABASE = 'gamer-pocket'
const LEGACY_STORE = 'games'
const DONE_KEY = 'gamer-pocket:legacy-migrated'

function toBytes(value: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof value === 'string') {
    // The prototype stored ROMs as "binary strings" (one byte per char).
    const bytes = new Uint8Array(value.length)
    for (let i = 0; i < value.length; i++) bytes[i] = value.charCodeAt(i) & 0xff
    return bytes
  }
  if (Array.isArray(value)) return Uint8Array.from(value as number[])
  if (value instanceof Uint8Array) return new Uint8Array(value)
  if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0))
  return null
}

/**
 * Imports ROMs and battery saves from the prototype app, once. Prototype
 * save states are not imported: they belong to a different emulator.
 * Returns the number of games imported.
 */
export async function migrateLegacyData(
  library: GameLibrary,
  storage: Storage = localStorage,
): Promise<number> {
  if (storage.getItem(DONE_KEY)) return 0
  let imported = 0
  try {
    // Avoid creating an empty legacy database as a side effect of opening it.
    const databases = await indexedDB.databases()
    if (databases.some((db) => db.name === LEGACY_DATABASE)) {
      const db = await openDB(LEGACY_DATABASE)
      if (db.objectStoreNames.contains(LEGACY_STORE)) {
        const keys = (await db.getAllKeys(LEGACY_STORE)).filter((k) => typeof k === 'string')
        const idsByTitle = new Map<string, string>()

        for (const key of keys.filter((k) => k.startsWith('ROM_'))) {
          const rom = toBytes(await db.get(LEGACY_STORE, key))
          if (!rom) continue
          const title = key.slice('ROM_'.length)
          try {
            const game = await library.addRom(rom, title)
            idsByTitle.set(title, game.id)
            imported++
          } catch {
            // Skip anything that isn't a valid ROM.
          }
        }

        for (const key of keys.filter((k) => k.startsWith('SRAM_'))) {
          const gameId = idsByTitle.get(key.slice('SRAM_'.length))
          const data = toBytes(await db.get(LEGACY_STORE, key))
          if (gameId && data?.length && !(await library.getSaveRam(gameId))) {
            await library.putSaveRam(gameId, data)
          }
        }
      }
      db.close()
    }
    storage.setItem(DONE_KEY, String(Date.now()))
  } catch (error) {
    console.warn('Could not import data from the previous version', error)
  }
  return imported
}
