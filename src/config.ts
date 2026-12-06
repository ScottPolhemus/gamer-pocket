import { DEFAULT_CORE, isCoreId, type CoreId } from './emulator/types.ts'
import type { RomSource } from './player/saveFile.ts'
import type { Settings } from './settings/schema.ts'

/**
 * A web tile build: one game, published with its ROM, and settings chosen
 * by its publisher (see scripts/tile.ts). Null in the app.
 */
export interface TileConfig {
  game: {
    /** SHA-256 of the ROM (hex). */
    id: string
    title: string
    /** The ROM's licence, shown in the tile. */
    license: string
  }
  /** The ROM, relative to the tile's page. */
  romUrl: string
  /** Where the published ROM can be downloaded, so the app can continue the game. */
  romSource: RomSource | null
  /** The app that "Continue in Gamer Pocket" opens. */
  appUrl: string
  settings: Settings
  frameBlending: boolean
}

/** Set by the tile build (see scripts/tile.ts); null in the app. */
export const TILE: TileConfig | null = __TILE__

/**
 * The emulator core games start on, chosen when the app is built with the
 * VITE_CORE environment variable (`sameboy`, `binjgb` or `mgba`); SameBoy
 * by default. vite.config.ts rejects any other value. Tiles always use
 * SameBoy.
 */
export const CORE: CoreId =
  !TILE && isCoreId(import.meta.env.VITE_CORE) ? import.meta.env.VITE_CORE : DEFAULT_CORE

/**
 * Whether frames are blended, on cores that can (see
 * EmulatorCore.setFrameBlending), chosen at build time with the
 * VITE_FRAME_BLENDING environment variable (`true` or `false`); on by
 * default. A tile's publisher chooses it in the tile's config.
 */
export const FRAME_BLENDING = TILE
  ? TILE.frameBlending
  : import.meta.env.VITE_FRAME_BLENDING !== 'false'
