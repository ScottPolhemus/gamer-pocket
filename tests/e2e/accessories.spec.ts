import type { Page } from '@playwright/test'

import { makeCameraTestRom, makeTiltTestRom } from '../fixtures/testRom.ts'
import {
  addTestRom,
  expect,
  expectShade,
  openApp,
  screen,
  SHADES,
  tapScreen,
  test,
} from './helpers.ts'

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

/**
 * Replaces the camera with a canvas of one grey level, set by
 * window.setCameraBrightness(value). Records the facing mode last asked for.
 */
async function stubCamera(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 240
    const context = canvas.getContext('2d')
    let brightness = 224
    const w = window as unknown as Record<string, unknown>
    w.setCameraBrightness = (value: number) => {
      brightness = value
    }
    setInterval(() => {
      if (!context) return
      context.fillStyle = `rgb(${brightness} ${brightness} ${brightness})`
      context.fillRect(0, 0, canvas.width, canvas.height)
    }, 30)
    navigator.mediaDevices.getUserMedia = (constraints) => {
      const video = constraints?.video
      w.cameraFacing = typeof video === 'object' ? JSON.stringify(video.facingMode ?? null) : null
      w.cameraOpen = true
      const stream = canvas.captureStream(30)
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track)
        track.stop = () => {
          w.cameraOpen = false
          stop()
        }
      }
      return Promise.resolve(stream)
    }
  })
}

test('the camera feeds the Game Boy Camera, while playing only', async ({ page, core }) => {
  await stubCamera(page)
  await openApp(page, core) // Again, now with the stub.
  await addTestRom(page, makeCameraTestRom())
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')

  await expectShade(page, SHADES.white)
  await page.evaluate(() => {
    ;(window as unknown as { setCameraBrightness: (v: number) => void }).setCameraBrightness(32)
  })
  await expectShade(page, SHADES.black)
  expect(
    await page.evaluate(() => (window as unknown as Record<string, unknown>).cameraFacing),
  ).toBe(JSON.stringify({ ideal: 'user' }))

  // Pausing turns the camera off; the pause menu picks the camera.
  await tapScreen(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Record<string, unknown>).cameraOpen))
    .toBe(false)
  await page.getByRole('combobox', { name: 'Camera' }).selectOption('Back camera')
  await tapScreen(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Record<string, unknown>).cameraFacing))
    .toBe(JSON.stringify({ ideal: 'environment' }))
  await expectShade(page, SHADES.black)
})
