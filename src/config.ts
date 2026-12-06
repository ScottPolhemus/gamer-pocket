import { DEFAULT_CORE, isCoreId, type CoreId } from './emulator/types.ts'

/**
 * The emulator core games start on, chosen when the app is built with the
 * VITE_CORE environment variable (`sameboy`, `binjgb` or `mgba`); SameBoy
 * by default. vite.config.ts rejects any other value.
 */
export const CORE: CoreId = isCoreId(import.meta.env.VITE_CORE)
  ? import.meta.env.VITE_CORE
  : DEFAULT_CORE

/**
 * Whether frames are blended, on cores that can (see
 * EmulatorCore.setFrameBlending), chosen at build time with the
 * VITE_FRAME_BLENDING environment variable (`true` or `false`); on by
 * default.
 */
export const FRAME_BLENDING = import.meta.env.VITE_FRAME_BLENDING !== 'false'
