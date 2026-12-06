/** The settings and their values (no React or storage, so scripts can use them too). */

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

/** What a Game Boy Camera cartridge sees. */
export const CAMERA_SOURCES = [
  { label: 'Front', value: 'user' },
  { label: 'Back', value: 'environment' },
  { label: 'None', value: 'off' },
] as const
export type CameraSource = (typeof CAMERA_SOURCES)[number]['value']

export interface Settings {
  color: ThemeColor
  screenFilter: ScreenFilter
  muted: boolean
  camera: CameraSource
  /** Rumble cartridges shake the gamepad (or the device). */
  rumble: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  color: 'rebeccapurple',
  screenFilter: 'lcd',
  muted: false,
  camera: 'user',
  rumble: true,
}

/** Settings from untrusted data: unknown or invalid values fall back to the defaults. */
export function parseSettings(value: unknown): Settings {
  const settings = { ...DEFAULT_SETTINGS }
  if (typeof value !== 'object' || value === null) return settings
  const stored = value as Partial<Record<keyof Settings, unknown>>
  if (THEME_COLORS.some((c) => c.value === stored.color)) {
    settings.color = stored.color as ThemeColor
  }
  if (SCREEN_FILTERS.some((f) => f.value === stored.screenFilter)) {
    settings.screenFilter = stored.screenFilter as ScreenFilter
  }
  if (typeof stored.muted === 'boolean') settings.muted = stored.muted
  if (typeof stored.rumble === 'boolean') settings.rumble = stored.rumble
  if (CAMERA_SOURCES.some((c) => c.value === stored.camera)) {
    settings.camera = stored.camera as CameraSource
  }
  return settings
}
