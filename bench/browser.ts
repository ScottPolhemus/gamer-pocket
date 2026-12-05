/**
 * Benchmarks the cores in Chromium (via Playwright):
 *
 * - emulation speed in a Worker, as the app runs it;
 * - cold load time of each core module (brotli-compressed, no HTTP cache)
 *   under throttled network and CPU profiles;
 * - the production app (dist/, so run `npm run build` first), cold: time
 *   until the UI is ready, and from pressing Start until the game runs.
 *
 *   npm run build && npm run bench:browser [-- --json out.json] [--only app]
 *
 * Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to use a pre-installed Chromium.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { createServer as createHttpServer } from 'node:http'
import { extname } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

import { chromium, type Page } from '@playwright/test'
import { createServer, type Plugin } from 'vite'

import type { LoadResult, SpeedResult } from './page.ts'
import { CORE_IDS, ROMS, testRom } from './workload.ts'

const ROOT = new URL('../', import.meta.url)
const SPEED_RUNS = 3
const LOAD_RUNS = 7
const APP_RUNS = 5

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}
const only = arg('--only')
const runSection = (name: 'speed' | 'load' | 'app') => !only || only === name

/** Network and CPU conditions for cold loads. */
const PROFILES = [
  // Lighthouse's default mobile throttling ("slow 4G", mid-range phone CPU).
  { id: 'slow-4g', label: 'Mobile, slow 4G', mbps: 1.6, rttMs: 150, cpuSlowdown: 4 },
  { id: 'fast-4g', label: 'Mobile, fast 4G', mbps: 9, rttMs: 60, cpuSlowdown: 4 },
  { id: 'broadband', label: 'Desktop, broadband', mbps: 50, rttMs: 20, cpuSlowdown: 1 },
] as const

/** Serves `*.wasm?br` brotli-compressed, as a production CDN would. */
function brotliWasm(): Plugin {
  const cache = new Map<string, Buffer>()
  return {
    name: 'brotli-wasm',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const [path = '', query] = (req.url ?? '').split('?')
        if (!path.endsWith('.wasm') || query !== 'br') {
          next()
          return
        }
        void (async () => {
          let body = cache.get(path)
          if (!body) {
            const raw = await readFile(new URL(path.slice(1), ROOT))
            body = brotli(raw)
            cache.set(path, body)
          }
          res.setHeader('Content-Type', 'application/wasm')
          res.setHeader('Content-Encoding', 'br')
          res.setHeader('Cache-Control', 'no-store')
          res.end(body)
        })().catch(next)
      })
    },
  }
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
}

function brotli(data: Buffer): Buffer {
  return brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })
}

/** Serves dist/ like a CDN: brotli-compressed, but never cached. */
async function serveDist(): Promise<{ url: string; close: () => void }> {
  const dist = new URL('dist/', ROOT)
  const cache = new Map<string, Buffer>()
  const server = createHttpServer((req, res) => {
    void (async () => {
      let path = new URL(req.url ?? '/', 'http://localhost').pathname.slice(1)
      if (!path || !extname(path)) path = 'index.html'
      let body = cache.get(path)
      if (!body) {
        body = brotli(await readFile(new URL(path, dist)))
        cache.set(path, body)
      }
      res.setHeader('Content-Type', CONTENT_TYPES[extname(path)] ?? 'application/octet-stream')
      res.setHeader('Content-Encoding', 'br')
      res.setHeader('Cache-Control', 'no-store')
      res.end(body)
    })().catch(() => {
      res.statusCode = 404
      res.end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No server address')
  return { url: `http://localhost:${String(address.port)}/`, close: () => server.close() }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

const server = await createServer({
  root: new URL('.', ROOT).pathname,
  configFile: false,
  logLevel: 'error',
  server: { port: 0, strictPort: false },
  optimizeDeps: { entries: ['bench/index.html'] },
  plugins: [brotliWasm()],
})
await server.listen()
const address = server.httpServer?.address()
if (!address || typeof address === 'string') throw new Error('No server address')
const benchUrl = `http://localhost:${String(address.port)}/bench/index.html`

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? undefined,
})
const runtime = `Chromium ${browser.version()}`
console.log(runtime)

async function openPage(): Promise<Page> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(benchUrl)
  await page.waitForFunction(() => typeof window.loadCore === 'function')
  return page
}

// --- Emulation speed ---------------------------------------------------------

const speed = []
for (const rom of runSection('speed') ? ROMS : []) {
  for (const core of CORE_IDS) {
    const runs: SpeedResult[] = []
    for (let i = 0; i < SPEED_RUNS; i++) {
      const page = await openPage()
      runs.push(await page.evaluate(([c, p]) => window.runSpeed(c, p), [core, rom.path] as const))
      await page.context().close()
    }
    const result = [...runs].sort((a, b) => a.meanMs - b.meanMs)[Math.floor(SPEED_RUNS / 2)]
    if (!result) continue
    speed.push({ rom: rom.id, core, ...result })
    console.log(
      `${rom.id.padEnd(11)} ${core.padEnd(7)} mean ${result.meanMs.toFixed(3)} ms  ` +
        `p99 ${result.p99Ms.toFixed(2)} ms  ${result.speed.toFixed(0)}x real time`,
    )
  }
}

// --- Cold load ---------------------------------------------------------------

const load = []
for (const profile of runSection('load') ? PROFILES : []) {
  for (const core of CORE_IDS) {
    const runs: LoadResult[] = []
    for (let i = 0; i < LOAD_RUNS; i++) {
      // A fresh context each time: empty HTTP and compiled-code caches.
      const page = await openPage()
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: profile.rttMs,
        downloadThroughput: (profile.mbps * 1e6) / 8,
        uploadThroughput: (profile.mbps * 1e6) / 8,
      })
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuSlowdown })
      runs.push(await page.evaluate((c) => window.loadCore(c), core))
      await page.context().close()
    }
    const result = {
      profile: profile.id,
      core,
      transferBytes: median(runs.map((r) => r.transferBytes)),
      downloadCompileMs: median(runs.map((r) => r.downloadCompileMs)),
      startMs: median(runs.map((r) => r.startMs)),
      firstFrameMs: median(runs.map((r) => r.firstFrameMs)),
      totalMs: median(runs.map((r) => r.totalMs)),
    }
    load.push(result)
    console.log(
      `${profile.id.padEnd(10)} ${core.padEnd(7)} ${String(result.transferBytes).padStart(6)} B  ` +
        `download+compile ${result.downloadCompileMs.toFixed(0)} ms  ` +
        `start ${result.startMs.toFixed(1)} ms  first frame ${result.firstFrameMs.toFixed(1)} ms  ` +
        `total ${result.totalMs.toFixed(0)} ms`,
    )
  }
}

// --- The app, cold -------------------------------------------------------------

const app = []
const dist = await serveDist()
for (const profile of runSection('app') ? PROFILES : []) {
  for (const core of CORE_IDS) {
    const runs: { uiReadyMs: number; startToRunningMs: number; pageBytes: number }[] = []
    for (let i = 0; i < APP_RUNS; i++) {
      // No service worker: measure a first visit's network, not the precache.
      const context = await browser.newContext({ serviceWorkers: 'block' })
      const page = await context.newPage()
      page.on('console', (message) => {
        if (message.type() === 'error') console.error(`  [page] ${message.text()}`)
      })
      page.on('pageerror', (error) => {
        console.error(`  [page] ${error.message}`)
      })
      // Set up a returning player (a ROM in the library, core chosen)...
      await page.goto(dist.url)
      await page.evaluate((c) => {
        localStorage.setItem('gamer-pocket:settings', JSON.stringify({ core: c }))
      }, core)
      await page.getByLabel('Add ROM File').setInputFiles({
        name: 'gptest.gb',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(testRom()),
      })
      await page.getByRole('button', { name: 'Start' }).waitFor()

      // ...then reload with an empty HTTP cache over a throttled connection.
      const cdp = await context.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.clearBrowserCache')
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: profile.rttMs,
        downloadThroughput: (profile.mbps * 1e6) / 8,
        uploadThroughput: (profile.mbps * 1e6) / 8,
      })
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuSlowdown })
      await page.reload()
      const gamePicker = page.getByRole('combobox', { name: 'Game' })
      await gamePicker.waitFor()
      const uiReadyMs = await page.evaluate(() => performance.now())
      await gamePicker.selectOption({ label: 'GPTEST' })
      const start = page.getByRole('button', { name: 'Start' })
      await start.waitFor()
      const running = page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const screen = document.querySelector<HTMLElement>('[data-testid="screen"]')
            const check = () => {
              if (screen?.dataset.status !== 'running') return false
              resolve(performance.now())
              return true
            }
            if (!check())
              new MutationObserver(check).observe(screen ?? document, { attributes: true })
          }),
      )
      const clickedMs = await page.evaluate(() => performance.now())
      await start.click()
      const runningMs = await running
      // Page-level resources only: the worker's own fetches (incl. the core) are not listed.
      const pageBytes = await page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .concat(performance.getEntriesByType('navigation'))
          .reduce((sum, e) => sum + (e as PerformanceResourceTiming).encodedBodySize, 0),
      )
      runs.push({ uiReadyMs, startToRunningMs: runningMs - clickedMs, pageBytes })
      await context.close()
    }
    const result = {
      profile: profile.id,
      core,
      pageBytes: median(runs.map((r) => r.pageBytes)),
      uiReadyMs: median(runs.map((r) => r.uiReadyMs)),
      startToRunningMs: median(runs.map((r) => r.startToRunningMs)),
    }
    app.push(result)
    console.log(
      `app ${profile.id.padEnd(10)} ${core.padEnd(7)} ${String(result.pageBytes).padStart(7)} B  ` +
        `UI ready ${result.uiReadyMs.toFixed(0)} ms  Start→running ${result.startToRunningMs.toFixed(0)} ms`,
    )
  }
}
dist.close()

await browser.close()
await server.close()

const jsonPath = arg('--json')
if (jsonPath) {
  await writeFile(
    jsonPath,
    JSON.stringify({ runtime, profiles: PROFILES, speed, load, app }, null, 2),
  )
}
