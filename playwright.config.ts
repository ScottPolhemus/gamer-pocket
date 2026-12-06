import { defineConfig, devices } from '@playwright/test'

import type { CoreId } from './src/emulator/types.ts'
import type { CoreOptions } from './tests/e2e/helpers.ts'

/**
 * The core is chosen when the app is built (VITE_CORE), so each core's
 * tests get their own build, served on its own port.
 */
const PORTS: Record<CoreId, number> = { sameboy: 4173, binjgb: 4174, mgba: 4175 }
const url = (core: CoreId) => `http://localhost:${String(PORTS[core])}`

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
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    // The other cores on desktop (touch handling doesn't depend on the core).
    {
      name: 'desktop-binjgb',
      use: { ...devices['Desktop Chrome'], core: 'binjgb', baseURL: url('binjgb') },
    },
    {
      name: 'desktop-mgba',
      use: { ...devices['Desktop Chrome'], core: 'mgba', baseURL: url('mgba') },
    },
  ],
  webServer: (Object.keys(PORTS) as CoreId[]).map((core) => {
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
})
