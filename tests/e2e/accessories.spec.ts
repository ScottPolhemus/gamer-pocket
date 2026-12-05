import type { Page } from '@playwright/test'

import { makeTiltTestRom } from '../fixtures/testRom.ts'
import { addTestRom, expect, expectShade, openApp, screen, SHADES, test } from './helpers.ts'

test.beforeEach(async ({ page, core }) => {
  await openApp(page, core)
})

function tilt(page: Page, beta: number, gamma: number): Promise<void> {
  return page.evaluate(
    ([beta, gamma]) => {
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta, gamma }))
    },
    [beta, gamma],
  )
}

/** Starts a game; tilt games show light gray while level (see makeTiltTestRom). */
async function startTiltGame(page: Page): Promise<void> {
  await addTestRom(page, makeTiltTestRom())
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.lightGray)
}

// Tilt games run on SameBoy whichever core is selected.
test('tilting the device tilts the cartridge', async ({ page }) => {
  await startTiltGame(page)
  // Held at 45°: the starting pose counts as level.
  await tilt(page, 45, 0)
  await expectShade(page, SHADES.lightGray)
  await tilt(page, 45, 90) // Right side down
  await expectShade(page, SHADES.darkGray)
  await tilt(page, 45, -90) // Left side down
  await expectShade(page, SHADES.white)
})

test('without a tilt sensor, the mouse tilts the cartridge', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Needs a mouse')
  await startTiltGame(page)
  await expect(page.getByRole('status')).toHaveText(/point the mouse at the screen/)

  const box = await screen(page).locator('canvas').boundingBox()
  if (!box) throw new Error('Screen not visible')
  await page.mouse.move(box.x + 1, box.y + box.height / 2) // Left edge
  await expectShade(page, SHADES.white)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expectShade(page, SHADES.lightGray)
})
