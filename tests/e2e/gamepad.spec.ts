import type { Page } from '@playwright/test'

import { makeTiltTestRom } from '../fixtures/testRom.ts'
import {
  addTestRom,
  expect,
  expectShade,
  openApp,
  screen,
  SHADES,
  startGame,
  test,
} from './helpers.ts'

interface TestPad {
  buttons: { pressed: boolean; touched: boolean; value: number }[]
  axes: number[]
}

/** A connected standard gamepad, controlled with setPad(). */
test.beforeEach(async ({ page, core }) => {
  await page.addInitScript(() => {
    const pad = {
      id: 'Test pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    }
    ;(window as unknown as { testPad: unknown }).testPad = pad
    navigator.getGamepads = () => [pad as unknown as Gamepad]
  })
  await openApp(page, core)
})

function setPad(page: Page, pressed: number[], axes = [0, 0, 0, 0]): Promise<void> {
  return page.evaluate(
    ([pressed, axes]) => {
      const pad = (window as unknown as { testPad: TestPad }).testPad
      pad.buttons.forEach((button, i) => {
        button.pressed = pressed.includes(i)
        button.value = button.pressed ? 1 : 0
      })
      pad.axes = axes
    },
    [pressed, axes] as const,
  )
}

test('a gamepad presses buttons', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)

  await setPad(page, [1]) // Right face button: A
  await expect(page.locator('[data-button="a"]')).toHaveAttribute('data-pressed', 'true')
  await expectShade(page, SHADES.lightGray)
  await setPad(page, [])
  await expect(page.locator('[data-button="a"]')).not.toHaveAttribute('data-pressed')

  await setPad(page, [0]) // Bottom face button: B
  await expectShade(page, SHADES.darkGray)
})

test("a gamepad's right stick tilts tilt cartridges", async ({ page }) => {
  await addTestRom(page, makeTiltTestRom())
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.lightGray)

  await setPad(page, [], [0, 0, -1, 0]) // Pushed left: left side lowered
  await expectShade(page, SHADES.white)
  await setPad(page, [])
  await expectShade(page, SHADES.lightGray)
})
