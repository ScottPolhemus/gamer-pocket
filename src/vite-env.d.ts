/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The emulator core to build the app with (see src/config.ts). */
  readonly VITE_CORE?: string
  /** Whether to blend frames: `true` (the default) or `false` (see src/config.ts). */
  readonly VITE_FRAME_BLENDING?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
