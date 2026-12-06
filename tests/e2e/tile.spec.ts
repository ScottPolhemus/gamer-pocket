import type { BrowserContext, Page } from '@playwright/test'

import { makeTestRom } from '../fixtures/testRom.ts'
import { TEST_PDS, TEST_PUBLISHER, TEST_TILE_NAME } from '../fixtures/testTile.ts'
import {
  expect,
  expectShade,
  pressKey,
  readDownload,
  resume,
  screen,
  SHADES,
  tapScreen,
  test,
} from './helpers.ts'

// The test ROM as a web tile (tests/fixtures/testTile.ts), in the local tile
// host (scripts/tile/host.ts): a sandboxed iframe on another origin, with
// the tiles spec's headers.

const tile = (page: Page) => page.frameLocator('iframe')

async function openTile(page: Page) {
  await page.goto('/')
  const frame = tile(page)
  await expect(frame.getByRole('heading', { name: TEST_TILE_NAME })).toBeVisible()
  return frame
}

async function play(page: Page) {
  const frame = await openTile(page)
  await frame.getByRole('button', { name: 'Play' }).click()
  await expect(screen(frame)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.white, frame)
  return frame
}

/** Answers for the test publisher's account, which holds the tile's ROM. */
async function servePublisher(context: BrowserContext): Promise<string[]> {
  const requests: string[] = []
  await context.route(`https://plc.directory/${TEST_PUBLISHER}`, (route) => {
    requests.push(route.request().url())
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        id: TEST_PUBLISHER,
        service: [
          { id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: TEST_PDS },
        ],
      },
    })
  })
  await context.route(`${TEST_PDS}/xrpc/com.atproto.sync.getBlob?**`, (route) => {
    requests.push(route.request().url())
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/octet-stream',
      body: Buffer.from(makeTestRom()),
    })
  })
  return requests
}

test('plays its game with its publisher’s settings', async ({ page }) => {
  const frame = await play(page)
  // Teal, as the tile's config chose.
  await expect(frame.locator('body')).toHaveCSS('background-color', 'rgb(0, 128, 128)')
  await pressKey(page, 'KeyZ') // B
  await expectShade(page, SHADES.darkGray, frame)

  // Settings can't be changed here: the app is where they are.
  await tapScreen(page, frame)
  await frame.getByRole('button', { name: 'Settings' }).click()
  await expect(frame.getByText('Teal')).toBeVisible()
  await expect(frame.getByRole('radio')).toHaveCount(0)
  await frame.getByRole('button', { name: 'Continue in Gamer Pocket' }).click()
  await expect(frame.getByRole('link', { name: 'Open Gamer Pocket' })).toBeVisible()
})

test('exports and imports full saves', async ({ page, browser }) => {
  const frame = await play(page)
  await pressKey(page, 'KeyZ')
  await expectShade(page, SHADES.darkGray, frame)
  await tapScreen(page, frame)
  await frame.getByRole('button', { name: 'Manage Save' }).click()
  await expect(frame.getByText("Progress in this tile isn't kept")).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await frame.getByRole('button', { name: 'Export Save File' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe(`${TEST_TILE_NAME}.gpsave`)
  const file = await readDownload(download)

  await frame.getByRole('button', { name: 'Back' }).click()
  await resume(frame)
  await pressKey(page, 'KeyX') // A
  await expectShade(page, SHADES.lightGray, frame)

  // The tile in a new browser context starts with empty storage, as tiles
  // do; it imports the save and resumes it.
  const fresh = await (await browser.newContext()).newPage()
  const freshTile = await openTile(fresh)
  await expect(freshTile.getByRole('button', { name: 'Play' })).toBeVisible()
  await freshTile.getByRole('button', { name: 'Manage Save' }).click()
  fresh.once('dialog', (dialog) => void dialog.accept())
  await freshTile.getByLabel('Import Save File').setInputFiles({
    name: `${TEST_TILE_NAME}.gpsave`,
    mimeType: 'application/octet-stream',
    buffer: file,
  })
  await expect(screen(freshTile)).toHaveAttribute('data-status', 'paused')
  await resume(freshTile)
  await expectShade(fresh, SHADES.darkGray, freshTile)
})

test('continues in the app where it left off', async ({ page, context, browser }) => {
  const publisher = await servePublisher(context)
  // No LCD grid in the app, so screen colours are exact.
  await context.addInitScript(() => {
    localStorage.setItem('gamer-pocket:settings', JSON.stringify({ screenFilter: 'none' }))
  })
  const frame = await play(page)
  await pressKey(page, 'KeyZ')
  await expectShade(page, SHADES.darkGray, frame)
  await tapScreen(page, frame)
  await frame.getByRole('button', { name: 'Continue in App' }).click()

  // The host opens the link in a new tab: the app, with the save in its fragment.
  const appPromise = context.waitForEvent('page')
  await frame.getByRole('link', { name: 'Open Gamer Pocket' }).click()
  const app = await appPromise
  await expect(screen(app)).toHaveAttribute('data-status', 'paused')
  expect(new URL(app.url()).hash).toBe('')
  // The ROM came from the account the tile was published to.
  expect(publisher).toHaveLength(2)
  await expect(app.getByRole('heading', { name: TEST_TILE_NAME })).toBeVisible()
  await resume(app)
  await expectShade(app, SHADES.darkGray)

  // The game is in the app's library now; continuing again asks before
  // replacing its save.
  await tapScreen(app)
  const link = await frame.getByRole('link', { name: 'Open Gamer Pocket' }).getAttribute('href')
  if (!link) throw new Error('No link')
  const dialog = app.waitForEvent('dialog')
  await app.goto(link)
  await (await dialog).dismiss()
  await expect(app.getByRole('heading', { name: TEST_TILE_NAME })).toBeVisible()
  expect(publisher).toHaveLength(2)

  // Continuing from a tile that was never played keeps the app's save.
  const unplayed = await (await browser.newContext()).newPage()
  const unplayedTile = await openTile(unplayed)
  await unplayedTile.getByRole('button', { name: 'Continue in App' }).click()
  const emptyLink = await unplayedTile
    .getByRole('link', { name: 'Open Gamer Pocket' })
    .getAttribute('href')
  if (!emptyLink) throw new Error('No link')
  app.on('dialog', () => {
    throw new Error('Asked to replace the save')
  })
  await app.goto(emptyLink)
  await expect(app.getByRole('button', { name: 'Resume' })).toBeVisible()
  await resume(app)
  await expectShade(app, SHADES.darkGray)
})
