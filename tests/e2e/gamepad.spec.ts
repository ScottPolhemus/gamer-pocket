import type { Page } from '@playwright/test'

import { supportsRumble } from '../../src/emulator/types.ts'
import { makeRumbleTestRom, makeTiltTestRom } from '../fixtures/testRom.ts'
import {
  addTestRom,
  tapScreen,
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

/** The gamepad's vibration: the strength it was last asked for (0 once reset). */
function padRumble(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { testRumble: number }).testRumble)
}

/** A connected standard gamepad that can rumble, controlled with setPad(). */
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
      vibrationActuator: {
        playEffect(_type: string, params: { strongMagnitude: number }) {
          ;(window as unknown as { testRumble: number }).testRumble = params.strongMagnitude
          return Promise.resolve('complete')
        },
        reset() {
          ;(window as unknown as { testRumble: number }).testRumble = 0
          return Promise.resolve('complete')
        },
      },
    }
    ;(window as unknown as { testPad: unknown }).testPad = pad
    ;(window as unknown as { testRumble: number }).testRumble = 0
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
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.lightGray)

  await setPad(page, [], [0, 0, -1, 0]) // Pushed left: left side lowered
  await expectShade(page, SHADES.white)
  await setPad(page, [])
  await expectShade(page, SHADES.lightGray)
})

test('rumble cartridges rumble the gamepad while playing', async ({ page, core }) => {
  test.skip(!supportsRumble(core), `${core} has no rumble`)
  await addTestRom(page, makeRumbleTestRom())
  await startGame(page)

  await setPad(page, [1]) // A runs the motor.
  await expect.poll(() => padRumble(page)).toBe(1)
  await setPad(page, [])
  await expect.poll(() => padRumble(page)).toBe(0)

  // Pausing stops it.
  await setPad(page, [1])
  await expect.poll(() => padRumble(page)).toBe(1)
  await tapScreen(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')
  await expect.poll(() => padRumble(page)).toBe(0)
})

/** Presses and releases one gamepad button. */
async function tapPad(page: Page, index: number): Promise<void> {
  await setPad(page, [index])
  await page.waitForTimeout(100)
  await setPad(page, [])
  await page.waitForTimeout(100)
}

test('a gamepad navigates the menus', async ({ page }) => {
  const UP = 12
  const RIGHT = 15
  const A = 1
  const B = 0
  await addTestRom(page)
  await startGame(page)
  await tapScreen(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')

  // The first press only shows the focus, on Resume.
  const resume = page.getByRole('button', { name: 'Resume' })
  await tapPad(page, UP)
  await expect(resume).toBeFocused()

  // The D-pad moves it; A clicks.
  await tapPad(page, UP)
  await expect(page.getByRole('button', { name: 'Manage Save' })).toBeFocused()
  await tapPad(page, UP)
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused()
  await tapPad(page, A)
  await expect(page.getByRole('radio', { name: 'Purple' })).toBeFocused()
  await tapPad(page, RIGHT)
  await expect(page.getByRole('radio', { name: 'Pink' })).toBeFocused()
  await tapPad(page, A)
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 20, 147)')

  // B does nothing.
  await tapPad(page, B)
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()

  // Back to the pause menu, then resume: A isn't held as the game starts.
  await tapPad(page, UP)
  await expect(page.getByRole('button', { name: 'Back' })).toBeFocused()
  await tapPad(page, A)
  await expect(resume).toBeFocused()
  await tapPad(page, A)
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.white)
})
