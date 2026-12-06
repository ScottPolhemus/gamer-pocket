import { useSyncExternalStore } from 'react'

import { TILE } from '../config.ts'
import { DEFAULT_SETTINGS, parseSettings, type Settings } from './schema.ts'

export * from './schema.ts'

const STORAGE_KEY = 'gamer-pocket:settings'

function parse(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS }
  try {
    return parseSettings(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export interface SettingsStore {
  get: () => Settings
  update: (patch: Partial<Settings>) => void
  subscribe: (listener: () => void) => () => void
}

/** Settings persisted in localStorage, kept in sync across tabs. */
export function createSettingsStore(storage: Storage = localStorage): SettingsStore {
  let settings = parse(storage.getItem(STORAGE_KEY))
  const listeners = new Set<() => void>()
  const notify = () => {
    for (const listener of listeners) listener()
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key !== STORAGE_KEY) return
      settings = parse(event.newValue)
      notify()
    })
  }

  return {
    get: () => settings,
    update(patch) {
      settings = { ...settings, ...patch }
      storage.setItem(STORAGE_KEY, JSON.stringify(settings))
      notify()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/**
 * Settings kept in memory only, starting from `initial`: a web tile's,
 * chosen by its publisher. (A tile's storage is emptied when it closes
 * anyway.)
 */
export function createMemorySettingsStore(initial: Settings): SettingsStore {
  let settings = { ...initial }
  const listeners = new Set<() => void>()
  return {
    get: () => settings,
    update(patch) {
      settings = { ...settings, ...patch }
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export const settingsStore = TILE ? createMemorySettingsStore(TILE.settings) : createSettingsStore()

export function useSettings(store: SettingsStore = settingsStore): Settings {
  return useSyncExternalStore(store.subscribe, store.get)
}
