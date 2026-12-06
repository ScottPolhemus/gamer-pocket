import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

import { CORES, isCoreId } from './src/emulator/types.ts'

// The emulator core the app is built with (see src/config.ts).
const core = process.env.VITE_CORE
if (core && !isCoreId(core)) {
  throw new Error(
    `VITE_CORE must be one of ${CORES.map(({ id }) => id).join(', ')}; got "${core}".`,
  )
}
// Whether to blend frames (see src/config.ts).
const frameBlending = process.env.VITE_FRAME_BLENDING
if (frameBlending && frameBlending !== 'true' && frameBlending !== 'false') {
  throw new Error(`VITE_FRAME_BLENDING must be true or false; got "${frameBlending}".`)
}

export default defineConfig({
  // Deploying under a sub-path (e.g. GitHub Pages): BASE_PATH=/gamer-pocket/ npm run build
  base: process.env.BASE_PATH ?? '/',
  // The app isn't a web tile (see src/config.ts and scripts/tile.ts).
  define: { __TILE__: 'null' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Gamer Pocket',
        short_name: 'Gamer Pocket',
        description: 'A pocket-sized Game Boy player for the web.',
        display: 'standalone',
        orientation: 'any',
        background_color: '#663399',
        theme_color: '#663399',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,wasm}'],
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2023',
  },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
    restoreMocks: true,
  },
})
