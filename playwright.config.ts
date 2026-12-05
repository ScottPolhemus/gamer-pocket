import { defineConfig, devices } from '@playwright/test'

import type { CoreOptions } from './tests/e2e/helpers.ts'

const PORT = 4173

export default defineConfig<CoreOptions>({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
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
    { name: 'desktop-binjgb', use: { ...devices['Desktop Chrome'], core: 'binjgb' } },
    { name: 'desktop-mgba', use: { ...devices['Desktop Chrome'], core: 'mgba' } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
