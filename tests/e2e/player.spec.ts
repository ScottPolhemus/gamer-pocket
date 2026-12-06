import { supportsRumble } from '../../src/emulator/types.ts'
import { makeTestRom } from '../fixtures/testRom.ts'
import {
  addTestRom,
  expect,
  expectShade,
  openApp,
  pressKey,
  resume,
  screen,
  SHADES,
  startGame,
  tapScreen,
  test,
} from './helpers.ts'

test.beforeEach(async ({ page }) => {
  await openApp(page)
})

test('plays a ROM with keyboard input', async ({ page }) => {
  await addTestRom(page)
  await expect(page.getByRole('button', { name: 'GPTEST' })).toHaveAttribute('aria-current', 'true')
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

test('pause, resume, restart and change game', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)
  await pressKey(page, 'KeyX')
  await expectShade(page, SHADES.lightGray)

  await tapScreen(page)
  await expect(page.getByRole('heading', { name: 'GPTEST' })).toBeVisible()
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')

  // Only the Resume button resumes; another tap on the screen doesn't.
  await tapScreen(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')
  await resume(page)

  // Restart keeps the battery save (the latched colour).
  await tapScreen(page)
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expectShade(page, SHADES.lightGray)

  await tapScreen(page)
  await page.getByRole('button', { name: 'Change Game' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'idle')
  await expect(page.getByRole('button', { name: 'Add ROM File' })).toBeVisible()

  // Back returns to the game's pause screen.
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')
  await expect(page.getByRole('heading', { name: 'GPTEST' })).toBeVisible()
  await page.getByRole('button', { name: 'Change Game' }).click()
  await expect(screen(page)).toHaveAttribute('data-status', 'idle')

  // The game stays in the library and can be resumed from its saved state.
  await page.getByRole('button', { name: 'GPTEST' }).click()
  await resume(page)
  await expectShade(page, SHADES.lightGray)
})

test('restores the paused game after a reload', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)
  await pressKey(page, 'KeyZ')
  await expectShade(page, SHADES.darkGray)
  await tapScreen(page)
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')

  await page.reload()
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')
  await resume(page)
  await expectShade(page, SHADES.darkGray)
})

test('saves every 15 seconds while playing', async ({ page }) => {
  await page.clock.install()
  await page.reload()
  await addTestRom(page)
  await startGame(page)
  const savedAt = () =>
    page.evaluate(
      () =>
        new Promise<number | null>((resolve, reject) => {
          const open = indexedDB.open('gamer-pocket-library')
          open.onerror = () => {
            reject(new Error('Could not open the library'))
          }
          open.onsuccess = () => {
            const store = open.result.transaction('saveStates').objectStore('saveStates')
            const all = store.getAll()
            all.onsuccess = () => {
              const [record] = all.result as { savedAt: number }[]
              resolve(record?.savedAt ?? null)
              open.result.close()
            }
          }
        }),
    )

  expect(await savedAt()).toBeNull()
  await page.clock.fastForward(14_000)
  await page.waitForTimeout(200)
  expect(await savedAt()).toBeNull()
  await page.clock.fastForward(1_000)
  await expect.poll(savedAt).not.toBeNull()
  const first = await savedAt()

  // And again, a full interval after that.
  await page.clock.fastForward(15_000)
  await expect.poll(savedAt).toBeGreaterThan(first ?? 0)
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
})

test('pausing finishes saving first, and leaving mid-save asks', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)

  // Hold the save store with another transaction, so the pause save waits.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('gamer-pocket-library')
        open.onsuccess = () => {
          const store = open.result.transaction('saveStates', 'readwrite').objectStore('saveStates')
          const w = window as unknown as { releaseSaves?: boolean }
          const keepAlive = () => {
            if (w.releaseSaves) return
            store.count().onsuccess = keepAlive
          }
          keepAlive()
          resolve()
        }
      }),
  )
  const leavingIsBlocked = () =>
    page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    })

  await tapScreen(page)
  await page.waitForTimeout(300)
  // Not shown as paused (no menu) until the state is stored...
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
  await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0)
  // ...and meanwhile, leaving the page asks first.
  expect(await leavingIsBlocked()).toBe(true)

  await page.evaluate(() => {
    ;(window as unknown as { releaseSaves: boolean }).releaseSaves = true
  })
  await expect(screen(page)).toHaveAttribute('data-status', 'paused')
  expect(await leavingIsBlocked()).toBe(false)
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
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible()
})

test('exports and imports battery saves', async ({ page }) => {
  await addTestRom(page)
  await startGame(page)
  await pressKey(page, 'KeyZ')
  await expectShade(page, SHADES.darkGray)
  await tapScreen(page)
  await page.getByRole('button', { name: 'Manage Save' }).click()
  await expect(page.getByText('GPTEST.sav')).toBeVisible()

  // Settings opened from here goes back here.
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Back' }).click()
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
  const toggle = (name: string) => page.getByRole('switch', { name })

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('radio', { name: 'Teal' }).check()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 128, 128)')
  await expect(toggle('LCD grid')).not.toBeChecked()
  await toggle('LCD grid').check()
  const mute = page.getByRole('button', { name: 'Mute' })
  await mute.click()
  await expect(mute).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Back' }).click()

  await page.reload()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 128, 128)')
  await expect(mute).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(toggle('LCD grid')).toBeChecked()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    /^data:image\/png/,
  )
})

test('switches turn over with a swipe', async ({ page }) => {
  const lcd = page.getByRole('switch', { name: 'LCD grid' })
  const swipe = async (dx: number) => {
    const box = await lcd.boundingBox()
    if (!box) throw new Error('LCD grid switch not visible')
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y, { steps: 5 })
    await page.mouse.up()
  }

  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(lcd).not.toBeChecked()
  // Left stays off, right turns it on (and the click that ends a swipe doesn't count).
  await swipe(-30)
  await expect(lcd).not.toBeChecked()
  await swipe(30)
  await expect(lcd).toBeChecked()
  await swipe(30)
  await expect(lcd).toBeChecked()
  await swipe(-30)
  await expect(lcd).not.toBeChecked()
  // A click without a swipe turns it over.
  await lcd.click()
  await expect(lcd).toBeChecked()
})

test('the Rumble setting shows only where rumble can be felt', async ({ page, core, isMobile }) => {
  const rumble = page.getByRole('switch', { name: 'Rumble' })
  const canRumble = supportsRumble(core)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('switch', { name: 'LCD grid' })).toBeVisible()

  // Phones vibrate themselves (Pixel 7 here); desktops don't.
  await expect(rumble).toHaveCount(canRumble && isMobile ? 1 : 0)
  if (isMobile) return

  // A gamepad connecting shows it, and disconnecting hides it again.
  const setGamepad = (connected: boolean) =>
    page.evaluate((connected) => {
      const pad = {
        id: 'Test pad',
        index: 0,
        connected: true,
        mapping: 'standard',
        timestamp: 0,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
      }
      navigator.getGamepads = () => (connected ? [pad as unknown as Gamepad] : [])
      window.dispatchEvent(new Event(connected ? 'gamepadconnected' : 'gamepaddisconnected'))
    }, connected)
  await setGamepad(true)
  await expect(rumble).toHaveCount(canRumble ? 1 : 0)
  await setGamepad(false)
  await expect(rumble).toHaveCount(0)
})

test('menus work with the keyboard', async ({ page }) => {
  await addTestRom(page)
  const settings = page.getByRole('button', { name: 'Settings' })
  await page.keyboard.press('Tab')
  await expect(settings).toBeFocused()

  // Enter opens Settings, and focus moves into it.
  await page.keyboard.press('Enter')
  const purple = page.getByRole('radio', { name: 'Purple' })
  await expect(purple).toBeFocused()

  // Left/right change a choice, as radio buttons do; up/down move between rows.
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Pink' })).toBeChecked()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 20, 147)')
  const lcd = page.getByRole('switch', { name: 'LCD grid' })
  await page.keyboard.press('ArrowDown')
  await expect(lcd).toBeFocused()

  // Space and Enter turn a switch over.
  await page.keyboard.press('Space')
  await expect(lcd).toBeChecked()
  await page.keyboard.press('Enter')
  await expect(lcd).not.toBeChecked()

  // Game keys aren't mapped to the joypad in menus.
  await page.keyboard.press('KeyX')
  await expect(screen(page)).toHaveAttribute('data-status', 'ready')

  // Escape goes to Back, as B does.
  const back = page.getByRole('button', { name: 'Back' })
  await page.keyboard.press('Escape')
  await expect(back).toBeFocused()
  // Left and right keep to the header row, past the nearer colours below.
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: 'Mute' })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(back).toBeFocused()
  // Shift+Tab and Tab move in order (past the colours and Mute).
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('radio', { name: 'Pink' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(back).toBeFocused()

  // Space presses Back; focus returns to the button that opened Settings.
  await page.keyboard.press('Space')
  await expect(settings).toBeFocused()

  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('button', { name: 'GPTEST' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(screen(page)).toHaveAttribute('data-status', 'running')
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

test('touching a control ticks the device', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'Uses Chromium touch emulation')
  await page.evaluate(() => {
    const w = window as unknown as { ticks: unknown[] }
    w.ticks = []
    navigator.vibrate = (pattern) => {
      w.ticks.push(pattern)
      return true
    }
  })
  const ticks = () => page.evaluate(() => (window as unknown as { ticks: unknown[] }).ticks)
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
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    points: { x: number; y: number }[],
  ) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((point, id) => ({ ...point, id })),
    })

  // A press ticks once, however long it's held...
  await touch('touchStart', [a])
  await expect(page.locator('[data-button="a"]')).toHaveAttribute('data-pressed', 'true')
  await touch('touchMove', [{ x: a.x + 2, y: a.y }])
  expect(await ticks()).toEqual([8])
  // ...and sliding onto another button ticks again.
  await touch('touchMove', [b])
  await expect(page.locator('[data-button="b"]')).toHaveAttribute('data-pressed', 'true')
  expect(await ticks()).toEqual([8, 8])
  await touch('touchEnd', [])
  await expect(page.locator('[data-pressed]')).toHaveCount(0)
  expect(await ticks()).toEqual([8, 8])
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
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect.poll(level).toBeGreaterThan(0.2)

  await tapScreen(page)
  await page.getByRole('button', { name: 'Mute' }).click()
  // Watch the output from the moment of resuming: no sound may leak out. The
  // analyser still holds audio from before pausing, so only look at the latest
  // render quantum, once the (frozen while suspended) clock has moved on.
  await page.evaluate(() => {
    const w = window as unknown as { analyser: AnalyserNode; peak: number }
    const { analyser } = w
    const data = new Float32Array(analyser.fftSize)
    const latest = data.subarray(data.length - 128)
    const start = analyser.context.currentTime
    w.peak = 0
    const sample = () => {
      if (analyser.context.currentTime > start) {
        analyser.getFloatTimeDomainData(data)
        w.peak = Math.max(w.peak, Math.max(...latest) - Math.min(...latest))
      }
      setTimeout(sample, 2)
    }
    sample()
  })
  await resume(page)
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as unknown as { peak: number }).peak)).toBeLessThan(
    0.001,
  )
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

  await page.getByRole('button', { name: 'GPTEST' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expectShade(page, SHADES.darkGray)
})
