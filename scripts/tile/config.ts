import { readFile } from 'node:fs/promises'
import { basename, dirname, extname, resolve } from 'node:path'

import { BUTTONS, type ButtonName } from '../../src/emulator/types.ts'
import { isDid } from '../../src/player/atproto.ts'
import {
  CAMERA_SOURCES,
  DEFAULT_SETTINGS,
  SCREEN_FILTERS,
  THEME_COLORS,
  type Settings,
} from '../../src/settings/schema.ts'
import type { BannerInput } from './images.ts'

export const DEFAULT_APP_URL = 'https://gamer-pocket.polhem.us/'

/** How big the tile would like to be, in CSS pixels (the host decides). */
export interface Sizing {
  width?: number
  height?: number
  minWidth?: number
  minHeight?: number
  maxWidth?: number
  maxHeight?: number
  fit?: 'none' | 'width' | 'height' | 'both'
}

/** Portrait, like the app on a phone: the screen above the controls. */
export const DEFAULT_SIZING: Sizing = { width: 400, height: 680, minWidth: 320, minHeight: 600 }

/** A tile's config file (e.g. tiles/my-game/tile.json), checked and resolved. */
export interface TileSource {
  /** Names the build's directory (dist-tiles/<slug>). */
  slug: string
  name: string
  description: string
  /** Absolute path of the ROM. */
  romPath: string
  license: string
  /** The DID or handle of the account the tile is published to. */
  publisher: string
  appUrl: string
  settings: Settings
  frameBlending: boolean
  /** A 16:9 image to use as the card banner, or how to capture one from the game. */
  banner: { path: string } | BannerInput
  sizing: Sizing
}

const KEYS = [
  'name',
  'description',
  'rom',
  'license',
  'publisher',
  'appUrl',
  'settings',
  'frameBlending',
  'banner',
  'sizing',
] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const graphemes = (text: string) => [...new Intl.Segmenter().segment(text)].length

/** Reads and checks a tile's config file; throws listing everything wrong with it. */
export async function loadTileSource(configPath: string): Promise<TileSource> {
  const path = resolve(configPath)
  const dir = dirname(path)
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    throw new Error(`Couldn't read ${configPath}: ${(error as Error).message}`, { cause: error })
  }
  if (!isRecord(raw)) throw new Error(`${configPath} must hold a JSON object`)

  const errors: string[] = []
  for (const key of Object.keys(raw)) {
    if (!(KEYS as readonly string[]).includes(key)) errors.push(`unknown field "${key}"`)
  }
  const text = (key: string, max: number): string => {
    const value = raw[key]
    if (typeof value !== 'string' || !value.trim()) {
      errors.push(`"${key}" is required (text)`)
      return ''
    }
    if (graphemes(value) > max) errors.push(`"${key}" is longer than ${String(max)} characters`)
    return value.trim()
  }

  const name = text('name', 100)
  const description = text('description', 300)
  const rom = text('rom', Infinity)
  const license = text('license', 200)
  const publisher = text('publisher', 253)
  if (publisher && !isDid(publisher) && !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(publisher)) {
    errors.push('"publisher" must be the DID (did:plc:…) or handle of the publishing account')
  }

  const appUrl = raw.appUrl ?? DEFAULT_APP_URL
  if (
    typeof appUrl !== 'string' ||
    !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(appUrl)
  ) {
    errors.push('"appUrl" must be an https:// address')
  }

  const settings = { ...DEFAULT_SETTINGS }
  if (raw.settings !== undefined) {
    if (!isRecord(raw.settings)) {
      errors.push('"settings" must be an object')
    } else {
      const options: Record<keyof Settings, readonly unknown[]> = {
        color: THEME_COLORS.map(({ value }) => value),
        screenFilter: SCREEN_FILTERS.map(({ value }) => value),
        camera: CAMERA_SOURCES.map(({ value }) => value),
        muted: [true, false],
        rumble: [true, false],
      }
      for (const [key, value] of Object.entries(raw.settings)) {
        const allowed = options[key as keyof Settings] as readonly unknown[] | undefined
        if (!allowed) errors.push(`unknown setting "${key}"`)
        else if (!allowed.includes(value)) {
          errors.push(
            `setting "${key}" must be one of ${allowed.map((v) => JSON.stringify(v)).join(', ')}`,
          )
        } else Object.assign(settings, { [key]: value })
      }
    }
  }

  const frameBlending = raw.frameBlending ?? true
  if (typeof frameBlending !== 'boolean') errors.push('"frameBlending" must be true or false')

  let banner: TileSource['banner'] = {
    seconds: 5,
    press: [],
    frameBlending: frameBlending === true,
  }
  if (typeof raw.banner === 'string') {
    if (!/\.(png|jpe?g)$/i.test(raw.banner)) errors.push('"banner" must be a .png or .jpg file')
    banner = { path: resolve(dir, raw.banner) }
  } else if (raw.banner !== undefined) {
    const value = raw.banner
    if (!isRecord(value)) {
      errors.push('"banner" must be an image file or { "seconds", "press" }')
    } else {
      const seconds = value.seconds ?? 5
      if (typeof seconds !== 'number' || !(seconds > 0 && seconds <= 120)) {
        errors.push('"banner.seconds" must be a number of seconds (up to 120)')
      }
      const press: { at: number; buttons: ButtonName[] }[] = []
      if (value.press !== undefined && !Array.isArray(value.press)) {
        errors.push('"banner.press" must be a list')
      }
      for (const entry of Array.isArray(value.press) ? (value.press as unknown[]) : []) {
        const buttons =
          isRecord(entry) && Array.isArray(entry.buttons) ? (entry.buttons as unknown[]) : null
        if (
          !isRecord(entry) ||
          typeof entry.at !== 'number' ||
          !buttons?.every((b) => (BUTTONS as readonly unknown[]).includes(b))
        ) {
          errors.push(
            `"banner.press" entries are { "at": seconds, "buttons": [${BUTTONS.join(', ')}] }`,
          )
          continue
        }
        press.push({ at: entry.at, buttons: buttons as ButtonName[] })
      }
      banner = { seconds: seconds as number, press, frameBlending: frameBlending === true }
    }
  }

  const sizing: Sizing = { ...DEFAULT_SIZING }
  if (raw.sizing !== undefined) {
    if (!isRecord(raw.sizing)) {
      errors.push('"sizing" must be an object')
    } else {
      for (const [key, value] of Object.entries(raw.sizing)) {
        if (key === 'fit') {
          if (!['none', 'width', 'height', 'both'].includes(value as string)) {
            errors.push('"sizing.fit" must be "none", "width", "height" or "both"')
          } else sizing.fit = value as Sizing['fit']
        } else if (
          ['width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight'].includes(key)
        ) {
          if (!Number.isInteger(value) || (value as number) < 48) {
            errors.push(`"sizing.${key}" must be a whole number of CSS pixels (48 or more)`)
          } else Object.assign(sizing, { [key]: value })
        } else errors.push(`unknown sizing field "${key}"`)
      }
    }
  }

  if (errors.length) {
    throw new Error(`${configPath} has problems:\n${errors.map((e) => `  - ${e}`).join('\n')}`)
  }
  const file = basename(path, extname(path))
  return {
    slug: file === 'tile' ? basename(dir) : file,
    name,
    description,
    romPath: resolve(dir, rom),
    license,
    publisher,
    appUrl: appUrl as string,
    settings,
    frameBlending: frameBlending as boolean,
    banner,
    sizing,
  }
}

/** The DID of the publishing account (resolving a handle with Bluesky's public API). */
export async function resolvePublisher(publisher: string): Promise<string> {
  if (isDid(publisher)) return publisher
  const url = `https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(publisher)}`
  const response = await fetch(url)
  const body = (await response.json().catch(() => null)) as { did?: unknown } | null
  if (!response.ok || typeof body?.did !== 'string' || !isDid(body.did)) {
    throw new Error(`Couldn't find the account ${publisher}; give its DID as "publisher" instead`)
  }
  return body.did
}
