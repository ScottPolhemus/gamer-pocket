import type { Page } from '@playwright/test'

import { supportsAccessories } from '../../src/emulator/types.ts'
import { makeCameraTestRom, makePrinterTestRom, makeTiltTestRom } from '../fixtures/testRom.ts'
import {
  addTestRom,
  expect,
  expectShade,
  openApp,
  resume,
  screen,
  SHADES,
  tapScreen,
  test,
} from './helpers.ts'

test.beforeEach(async ({ page }) => {
  await openApp(page)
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
  await page.getByRole('button', { name: 'Start', exact: true }).click()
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

/** Dispatches a DeviceMotionEvent (m/s², device axes). */
function move(
  page: Page,
  acceleration: [number, number, number],
  withGravity: [number, number, number],
): Promise<void> {
  return page.evaluate(
    ([[x, y, z], [gx, gy, gz]]) => {
      window.dispatchEvent(
        new DeviceMotionEvent('devicemotion', {
          acceleration: { x, y, z },
          accelerationIncludingGravity: { x: gx, y: gy, z: gz },
          interval: 16,
        }),
      )
    },
    [acceleration, withGravity] as const,
  )
}

const G = 9.80665
/** Gravity's reading when held at 45° (beta), as the spec defines it. */
const HELD_AT_45: [number, number, number] = [0, G * Math.SQRT1_2, G * Math.SQRT1_2]

test('moving the device registers, like flicking the cartridge', async ({ page }) => {
  await startTiltGame(page)
  await tilt(page, 45, 0)
  // Pushed right at 1 g: what a flick feels like, not a tilt.
  await move(page, [G, 0, 0], HELD_AT_45)
  await expectShade(page, SHADES.white)
  await move(page, [0, 0, 0], HELD_AT_45)
  await expectShade(page, SHADES.lightGray)
})

test('device motion read the other way round (older iOS) is detected', async ({ page }) => {
  await startTiltGame(page)
  await tilt(page, 45, 0)
  const inverted = HELD_AT_45.map((v) => -v) as [number, number, number]
  await move(page, [-G, 0, 0], inverted)
  await expectShade(page, SHADES.white)
})

test('tilt sensitivity scales the reading', async ({ page }) => {
  await startTiltGame(page)
  // Left side lowered by asin(0.25): x = 0.25 shows dark gray, 0.5 white.
  const angle = (Math.asin(0.25) * 180) / Math.PI
  await tilt(page, 45, 0)
  await tilt(page, 45, -angle)
  await expectShade(page, SHADES.darkGray)

  await tapScreen(page)
  const sensitivity = page.getByRole('button', { name: /^Tilt/ })
  await expect(sensitivity).toHaveAccessibleName('Tilt Normal')
  await sensitivity.click() // High
  await sensitivity.click()
  await expect(sensitivity).toHaveAccessibleName('Tilt Max')
  await resume(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await tilt(page, 45, 0) // Level again (resuming recentres)
  await tilt(page, 45, -angle)
  await expectShade(page, SHADES.white)
})

test('without a tilt sensor, the mouse tilts the cartridge', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Needs a mouse')
  await startTiltGame(page)
  await expect(page.getByRole('status')).toHaveText(/tilt with the mouse/)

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

test('the camera feeds the Game Boy Camera, while playing only', async ({ page }) => {
  await stubCamera(page)
  await openApp(page) // Again, now with the stub.
  await addTestRom(page, makeCameraTestRom())
  await page.getByRole('button', { name: 'Start', exact: true }).click()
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
  const camera = page.getByRole('button', { name: /^Camera/ })
  await expect(camera).toHaveAccessibleName('Camera Front')
  await camera.click()
  await expect(camera).toHaveAccessibleName('Camera Back')
  await resume(page)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Record<string, unknown>).cameraFacing))
    .toBe(JSON.stringify({ ideal: 'environment' }))
  await expectShade(page, SHADES.black)
})

test('printouts are kept, shown, saved and deleted', async ({ page, core }) => {
  test.skip(!supportsAccessories(core), 'The printer needs SameBoy')
  await addTestRom(page, makePrinterTestRom())
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  // One strip, then a paper feed: the page is finished at once.
  await expect(page.getByRole('status')).toHaveText(/Printed!/)

  // Printouts are kept across visits.
  await page.reload()
  // The library's header button, or the pause menu's tile.
  await page.getByRole('button', { name: /^Printouts/ }).click()
  const image = page.getByRole('img', { name: 'Printout from GPTEST' })
  await expect(image).toBeVisible()
  // Two rows of black tiles: 160 x 16 dots.
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
    .toEqual([160, 16])

  // Browsers without Web Share for files download the image instead.
  const save = page.getByRole('button', { name: 'Save' })
  if (await save.isVisible()) {
    const download = page.waitForEvent('download')
    await save.click()
    expect((await download).suggestedFilename()).toMatch(/^GPTEST printout .*\.png$/)
  }

  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('Nothing printed yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Printouts/ })).toHaveCount(0)
})
