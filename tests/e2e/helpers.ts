import { test as base, expect, type Page } from '@playwright/test'

import { DEFAULT_CORE, type CoreId } from '../../src/emulator/types.ts'
import { makeTestRom } from '../fixtures/testRom.ts'

export interface CoreOptions {
  /** The core the app under test was built with (see playwright.config.ts). */
  core: CoreId
}

export const test = base.extend<CoreOptions>({
  core: [DEFAULT_CORE, { option: true }],
})
export { expect }

/** Screen colours produced by the test ROM (see tests/fixtures/testRom.ts). */
export const SHADES = { white: 255, lightGray: 170, darkGray: 85, black: 0 } as const

/** Starts with a clean slate and no LCD grid, so screen colours are exact. */
export async function openApp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-initialised')) {
      sessionStorage.setItem('e2e-initialised', '1')
      localStorage.setItem('gamer-pocket:settings', JSON.stringify({ screenFilter: 'none' }))
    }
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Add ROM File' })).toBeVisible()
}

export async function addTestRom(page: Page, rom = makeTestRom()): Promise<void> {
  await page.getByLabel('Add ROM File').setInputFiles({
    name: 'gptest.gb',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(rom),
  })
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible()
}

/** Starts the selected game and waits until it is running and drawing. */
export async function startGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.white)
}

export function screen(page: Page) {
  return page.getByTestId('screen')
}

/** Taps the screen bezel, away from any menu buttons (pauses a running game). */
export async function tapScreen(page: Page): Promise<void> {
  const box = await screen(page).boundingBox()
  if (!box) throw new Error('Screen not visible')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 8)
}

/** Resumes from the pause menu. */
export async function resume(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
}

/** Grey level at the centre of the emulator screen (rendered by the worker). */
export async function screenShade(page: Page): Promise<number> {
  const [red] = await screenColor(page)
  return red
}

/** [red, green, blue] at the centre of the emulator screen. */
export async function screenColor(page: Page): Promise<[number, number, number]> {
  const canvas = screen(page).locator('canvas')
  const png = await canvas.screenshot({ animations: 'disabled' })
  return page.evaluate(async (base64) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No 2D context')
    ctx.drawImage(bitmap, 0, 0)
    const [r = 0, g = 0, b = 0] = ctx.getImageData(bitmap.width >> 1, bitmap.height >> 1, 1, 1).data
    return [r, g, b] as [number, number, number]
  }, png.toString('base64'))
}

/**
 * Waits for the screen to show a shade. Cores differ slightly (mGBA's palette
 * is RGB555, so its greys are 173 and 82), hence the tolerance.
 */
export async function expectShade(page: Page, shade: number): Promise<void> {
  await expect
    .poll(async () => Math.abs((await screenShade(page)) - shade), { timeout: 5000 })
    .toBeLessThanOrEqual(4)
}

/** Holds a key for a few frames. */
export async function pressKey(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key)
  await page.waitForTimeout(150)
  await page.keyboard.up(key)
}
