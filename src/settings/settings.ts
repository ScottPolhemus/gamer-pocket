import { useSyncExternalStore } from 'react'

import { DEFAULT_CORE, isCoreId, type CoreId } from '../emulator/types.ts'

export const THEME_COLORS = [
  { label: 'Purple', value: 'rebeccapurple' },
  { label: 'Pink', value: 'deeppink' },
  { label: 'Red', value: 'crimson' },
  { label: 'Yellow', value: 'gold' },
  { label: 'Lime', value: 'limegreen' },
  { label: 'Green', value: 'seagreen' },
  { label: 'Teal', value: 'teal' },
  { label: 'Ice', value: 'deepskyblue' },
  { label: 'Blue', value: 'mediumblue' },
  { label: 'Silver', value: 'lightsteelblue' },
  { label: 'Black', value: 'black' },
] as const
export type ThemeColor = (typeof THEME_COLORS)[number]['value']

export const SCREEN_FILTERS = [
  { label: 'None', value: 'none' },
  { label: 'LCD', value: 'lcd' },
] as const
export type ScreenFilter = (typeof SCREEN_FILTERS)[number]['value']

/** Whether to blend frames, on cores that can (see EmulatorCore.setFrameBlending). */
export const FRAME_BLENDING = [
  { label: 'Blending', value: true },
  { label: 'No blending', value: false },
] as const

/** What a Game Boy Camera cartridge sees. */
export const CAMERA_SOURCES = [
  { label: 'Front camera', value: 'user' },
  { label: 'Back camera', value: 'environment' },
  { label: 'No camera', value: 'off' },
] as const
export type CameraSource = (typeof CAMERA_SOURCES)[number]['value']

export interface Settings {
  color: ThemeColor
  screenFilter: ScreenFilter
  frameBlending: boolean
  muted: boolean
  /** The emulator core new games start on. */
  core: CoreId
  camera: CameraSource
  /** Rumble cartridges shake the gamepad (or the device). */
  rumble: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  color: 'rebeccapurple',
  screenFilter: 'lcd',
  // SameBoy's own default.
  frameBlending: true,
  muted: false,
  core: DEFAULT_CORE,
  camera: 'user',
  rumble: true,
}

const STORAGE_KEY = 'gamer-pocket:settings'

function parse(raw: string | null): Settings {
  const settings = { ...DEFAULT_SETTINGS }
  if (!raw) return settings
  try {
    const stored = JSON.parse(raw) as Partial<Record<keyof Settings, unknown>>
    if (THEME_COLORS.some((c) => c.value === stored.color)) {
      settings.color = stored.color as ThemeColor
    }
    if (SCREEN_FILTERS.some((f) => f.value === stored.screenFilter)) {
      settings.screenFilter = stored.screenFilter as ScreenFilter
    }
    if (typeof stored.frameBlending === 'boolean') settings.frameBlending = stored.frameBlending
    if (typeof stored.muted === 'boolean') settings.muted = stored.muted
    if (typeof stored.rumble === 'boolean') settings.rumble = stored.rumble
    if (isCoreId(stored.core)) settings.core = stored.core
    if (CAMERA_SOURCES.some((c) => c.value === stored.camera)) {
      settings.camera = stored.camera as CameraSource
    }
  } catch {
    // Fall back to defaults.
  }
  return settings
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

export const settingsStore = createSettingsStore()

export function useSettings(store: SettingsStore = settingsStore): Settings {
  return useSyncExternalStore(store.subscribe, store.get)
}
