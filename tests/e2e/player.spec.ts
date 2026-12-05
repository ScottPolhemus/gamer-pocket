import { CORES, type CoreId } from '../../src/emulator/types.ts'
import { makeTestRom } from '../fixtures/testRom.ts'
import {
  addTestRom,
  expect,
  expectShade,
  openApp,
  pressKey,
  screen,
  screenShade,
  SHADES,
  startGame,
  tapScreen,
  test,
} from './helpers.ts'

test.beforeEach(async ({ page, core }) => {
  await openApp(page, core)
})

test('plays a ROM with keyboard input', async ({ page }) => {
  await addTestRom(page)
  await expect(page.getByRole('combobox', { name: 'Game' })).toHaveValue(/[0-9a-f]{64}/)
  await startGame(page)

  await pressKey(page, 'KeyX') // A
  await expectShade(page, SHADES.lightGray)
  await pressKey(page, 'KeyZ') // B
  await expectShade(page, SHADES.darkGray)
})

test('on-screen controls press buttons', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)

  const a = page.locator('[data-button="a"]')
  const box = await a.boundingBox()
  if (!box) throw new Error('A button not visible')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(a).toHaveAttribute('data-pressed', 'true')
  await expectShade(page, SHADES.lightGray)
  await page.mouse.up()
  await expect(a).not.toHaveAttribute('data-pressed')
})

test('pause, resume, restart and change ROM', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)
  await pressKey(page, 'KeyX')
  await expectShade(page, SHADES.lightGray)

  await tapScreen(page)
  await expect(page.getByText('Paused - Tap screen to resume')).toBeVisible()
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')

  await tapScreen(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'running')

  // Restart keeps the battery save (the latched colour).
  await tapScreen(page)
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.lightGray)

  await tapScreen(page)
  await page.getByRole('button', { name: 'Change ROM' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'idle')
  await expect(page.getByRole('button', { name: 'Add ROM File' })).toBeVisible()

  // The game stays in the library and can be resumed from its saved state.
  await page.getByRole('combobox', { name: 'Game' }).selectOption({ label: 'GPTEST' })
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.lightGray)
})

test('restores the paused game after a reload', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)
  await pressKey(page, 'KeyZ')
  await expectShade(page, SHADES.darkGray)
  await tapScreen(page)
  await expect(page.getByText('Paused - Tap screen to resume')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Paused - Tap screen to resume')).toBeVisible()
  await tapScreen(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.darkGray)
})

test('saved games resume on the core that saved them', async ({ page, core }) => {
  // The cores render the test ROM's light gray slightly differently.
  const LIGHT_GRAY: Record<CoreId, number> = { sameboy: 170, binjgb: 170, mgba: 173 }
  const index = CORES.findIndex(({ id }) => id === core)
  const other = CORES[(index + 1) % CORES.length] ?? CORES[0]
  const otherCore = other.id

  await addTestRom(page)
  await startGame(page)
  await pressKey(page, 'KeyX')
  await expect.poll(() => screenShade(page)).toBe(LIGHT_GRAY[core])

  await tapScreen(page)
  await page.getByRole('button', { name: 'Change ROM' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('combobox', { name: 'Core' }).selectOption({ label: `${other.label} core` })
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('combobox', { name: 'Game' }).selectOption({ label: 'GPTEST' })

  // Resuming restores the save state on its own core...
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expect.poll(() => screenShade(page)).toBe(LIGHT_GRAY[core])

  // ...while starting afresh uses the selected core, with the battery save.
  await tapScreen(page)
  await page.getByRole('button', { name: 'Change ROM' }).click()
  await page.getByRole('combobox', { name: 'Game' }).selectOption({ label: 'GPTEST' })
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expect.poll(() => screenShade(page)).toBe(LIGHT_GRAY[otherCore])
})

test('saves automatically when the page is hidden', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)
  await pressKey(page, 'KeyX')
  await expectShade(page, SHADES.lightGray)

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open('gamer-pocket-library')
            open.onsuccess = () => {
              const count = open.result.transaction('saveStates').objectStore('saveStates').count()
              count.onsuccess = () => {
                resolve(count.result)
              }
            }
          }),
      ),
    )
    .toBe(1)

  await page.reload()
  await expect(page.getByText('Paused - Tap screen to resume')).toBeVisible()
})

test('exports and imports battery saves', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)
  await pressKey(page, 'KeyZ')
  await expectShade(page, SHADES.darkGray)
  await tapScreen(page)
  await page.getByRole('button', { name: 'Manage Save' }).click()
  await expect(page.getByText('GPTEST.sav')).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Save File' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('GPTEST.sav')
  const stream = await download.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk as Buffer)
  const save = Buffer.concat(chunks)
  expect(save).toHaveLength(8192)
  expect(save[0]).toBe(0b10) // B

  // Import a save where A+B were last pressed (black screen).
  save[0] = 0b11
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByLabel('Import Save File').setInputFiles({
    name: 'GPTEST.sav',
    mimeType: 'application/octet-stream',
    buffer: save,
  })
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.black)
})

test('settings change the theme and persist', async ({ page }) => {
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('combobox', { name: 'Color' }).selectOption({ label: 'Teal' })
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 128, 128)')
  await page.getByRole('combobox', { name: 'Screen filter' }).selectOption({ label: 'LCD' })
  const blending = page.getByRole('combobox', { name: 'Frame blending' })
  await expect(blending).toHaveValue('true')
  await blending.selectOption({ label: 'No blending' })
  await page.getByRole('button', { name: 'Back' }).click()

  await page.getByText('Mute').click()
  await expect(page.getByRole('checkbox')).toBeChecked()

  await page.reload()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 128, 128)')
  await expect(page.getByRole('checkbox')).toBeChecked()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('combobox', { name: 'Frame blending' })).toHaveValue('false')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    /^data:image\/png/,
  )
})

test('rejects files that are not ROMs', async ({ page }) => {
  await page.getByLabel('Add ROM File').setInputFiles({
    name: 'notes.gb',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  })
  await expect(page.getByRole('alert')).toHaveText("That file isn't a Game Boy ROM.")
})

test('multi-touch presses several buttons at once', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'Uses Chromium touch emulation')
  await addTestRom(page)
  await startGame(page)

  const centre = async (button: string) => {
    const box = await page.locator(`[data-button="${button}"]`).boundingBox()
    if (!box) throw new Error(`${button} not visible`)
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const a = await centre('a')
  const b = await centre('b')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { ...a, id: 1 },
      { ...b, id: 2 },
    ],
  })
  await expect(page.locator('[data-pressed]')).toHaveCount(2)
  await expectShade(page, SHADES.black)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('[data-pressed]')).toHaveCount(0)
})

test('touches on the controls are cancelled, so holding one shows no magnifier', async ({
  page,
  browserName,
  isMobile,
}) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'Uses Chromium touch emulation')
  await addTestRom(page)
  await startGame(page)
  // Runs after the app's own listener, which is added on load.
  await page.evaluate(() => {
    window.addEventListener('touchstart', (event) => {
      document.body.dataset.touchCancelled = String(event.defaultPrevented)
    })
  })
  const cdp = await page.context().newCDPSession(page)
  const touch = async (box: { x: number; y: number; width: number; height: number } | null) => {
    if (!box) throw new Error('Not visible')
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  }
  const release = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

  const a = page.locator('[data-button="a"]')
  await touch(await a.boundingBox())
  await expect(page.locator('body')).toHaveAttribute('data-touch-cancelled', 'true')
  // The button is still pressed: pointer events are not cancelled.
  await expect(a).toHaveAttribute('data-pressed', 'true')
  await release()
  await expect(a).not.toHaveAttribute('data-pressed')

  // The screen keeps native touches (taps pause, menus scroll).
  await touch(await screen(page).boundingBox())
  await expect(page.locator('body')).toHaveAttribute('data-touch-cancelled', 'false')
  await release()
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')
})

test('plays audio, and mute silences it', async ({ page }) => {
  // Tap the final output (after the volume control) with an analyser.
  await page.addInitScript(() => {
    // Patching the prototype method is the point here.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => AudioNode
    const patched = function (this: AudioNode, ...args: unknown[]) {
      if (this instanceof GainNode && args[0] instanceof AudioDestinationNode) {
        const analyser = this.context.createAnalyser()
        connect.call(this, analyser)
        ;(window as unknown as { analyser: AnalyserNode }).analyser = analyser
      }
      return connect.apply(this, args)
    }
    Object.defineProperty(AudioNode.prototype, 'connect', { value: patched })
  })
  await page.reload()
  const level = () =>
    page.evaluate(() => {
      const { analyser } = window as unknown as { analyser: AnalyserNode }
      const data = new Float32Array(analyser.fftSize)
      analyser.getFloatTimeDomainData(data)
      return Math.max(...data) - Math.min(...data) // peak-to-peak
    })

  await addTestRom(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await expect.poll(level).toBeGreaterThan(0.2)

  await tapScreen(page)
  await page.getByText('Mute').click()
  await tapScreen(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expect.poll(level).toBeLessThan(0.001)
})

test('imports games and saves from the previous version', async ({ page }) => {
  const rom = Array.from(makeTestRom())
  await page.evaluate(
    (romBytes) =>
      new Promise<void>((resolve, reject) => {
        // The prototype's localforage database: binary-string ROMs, array SRAM.
        const open = indexedDB.open('gamer-pocket', 2)
        open.onupgradeneeded = () => open.result.createObjectStore('games')
        open.onerror = () => {
          reject(open.error ?? new Error('open failed'))
        }
        open.onsuccess = () => {
          const tx = open.result.transaction('games', 'readwrite')
          const store = tx.objectStore('games')
          store.put(String.fromCharCode(...romBytes), 'ROM_GPTEST')
          const sram = new Array<number>(8192).fill(0)
          sram[0] = 0b10 // B was last pressed
          sram[2] = 0xa5
          store.put(sram, 'SRAM_GPTEST')
          tx.oncomplete = () => {
            open.result.close()
            resolve()
          }
        }
      }),
    rom,
  )
  await page.evaluate(() => {
    localStorage.removeItem('gamer-pocket:legacy-migrated')
  })
  await page.reload()

  await page.getByRole('combobox', { name: 'Game' }).selectOption({ label: 'GPTEST' })
  await page.getByRole('button', { name: 'Start' }).click()
  await expectShade(page, SHADES.darkGray)
})
