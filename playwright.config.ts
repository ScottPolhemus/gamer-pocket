import { defineConfig, devices } from '@playwright/test'

import type { CoreId } from './src/emulator/types.ts'
import type { CoreOptions } from './tests/e2e/helpers.ts'

/**
 * The core is chosen when the app is built (VITE_CORE), so each core's
 * tests get their own build, served on its own port.
 */
const PORTS: Record<CoreId, number> = { sameboy: 4173, binjgb: 4174, mgba: 4175 }
const url = (core: CoreId) => `http://localhost:${String(PORTS[core])}`
/**
 * A web tile of the test ROM, shown by the local tile host (scripts/tile.ts
 * preview). It continues in the SameBoy build of the app.
 */
const TILE_PORT = 4176
const TILE_URL = `http://localhost:${String(TILE_PORT)}`
const TILE_SPEC = 'tile.spec.ts'

export default defineConfig<CoreOptions>({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: url('sameboy'),
    trace: 'off',
    launchOptions: {
      // Use a pre-installed Chromium when available (e.g. in sandboxes).
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? undefined,
    },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: TILE_SPEC },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: TILE_SPEC },
    // The other cores on desktop (touch handling doesn't depend on the core).
    {
      name: 'desktop-binjgb',
      use: { ...devices['Desktop Chrome'], core: 'binjgb', baseURL: url('binjgb') },
      testIgnore: TILE_SPEC,
    },
    {
      name: 'desktop-mgba',
      use: { ...devices['Desktop Chrome'], core: 'mgba', baseURL: url('mgba') },
      testIgnore: TILE_SPEC,
    },
    {
      name: 'tile',
      use: { ...devices['Desktop Chrome'], baseURL: TILE_URL },
      testMatch: TILE_SPEC,
    },
  ],
  webServer: [
    ...(Object.keys(PORTS) as CoreId[]).map((core) => {
      const outDir = `dist-e2e/${core}`
      const port = String(PORTS[core])
      return {
        // --bypass-lock: Vite otherwise allows one preview server per project.
        command: `npx vite build --outDir ${outDir} && npx vite preview --outDir ${outDir} --port ${port} --strictPort --bypass-lock`,
        env: { VITE_CORE: core },
        url: url(core),
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      }
    }),
    {
      command: [
        `node tests/fixtures/testTile.ts dist-e2e/tile-src ${url('sameboy')}/`,
        `node scripts/tile.ts preview dist-e2e/tile-src/tile.json --out dist-e2e/tile --port ${String(TILE_PORT)}`,
      ].join(' && '),
      url: TILE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
