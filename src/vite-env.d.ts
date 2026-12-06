/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The emulator core to build the app with (see src/config.ts). */
  readonly VITE_CORE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
