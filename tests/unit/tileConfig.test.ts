import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { DEFAULT_APP_URL, DEFAULT_SIZING, loadTileSource } from '../../scripts/tile/config.ts'
import { DEFAULT_SETTINGS } from '../../src/settings/schema.ts'

const MINIMAL = {
  name: 'Tobu Tobu Girl',
  description: 'An arcade platformer.',
  rom: 'game.gb',
  license: 'MIT',
  publisher: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa',
}

async function load(config: unknown, fileName = 'tile.json') {
  const dir = join(await mkdtemp(join(tmpdir(), 'tile-')), 'tobu')
  await mkdir(dir)
  const path = join(dir, fileName)
  await writeFile(path, JSON.stringify(config))
  return { dir, source: () => loadTileSource(path) }
}

describe('tile configs', () => {
  it('fill in defaults', async () => {
    const { dir, source } = await load(MINIMAL)
    const { name, description, license, publisher } = MINIMAL
    expect(await source()).toEqual({
      slug: 'tobu',
      name,
      description,
      license,
      publisher,
      romPath: join(dir, 'game.gb'),
      appUrl: DEFAULT_APP_URL,
      settings: DEFAULT_SETTINGS,
      frameBlending: true,
      banner: { seconds: 5, press: [], frameBlending: true },
      sizing: DEFAULT_SIZING,
    })
  })

  it('take settings, a banner and sizing', async () => {
    const { source } = await load(
      {
        ...MINIMAL,
        settings: { color: 'teal', screenFilter: 'none', rumble: false },
        frameBlending: false,
        banner: { seconds: 8, press: [{ at: 3, buttons: ['start'] }] },
        sizing: { width: 360, fit: 'both' },
      },
      'tobu-teal.json',
    )
    expect(await source()).toMatchObject({
      slug: 'tobu-teal',
      settings: { ...DEFAULT_SETTINGS, color: 'teal', screenFilter: 'none', rumble: false },
      banner: { seconds: 8, press: [{ at: 3, buttons: ['start'] }], frameBlending: false },
      sizing: { ...DEFAULT_SIZING, width: 360, fit: 'both' },
    })
  })

  it('list everything wrong', async () => {
    const { source } = await load({
      ...MINIMAL,
      name: '',
      publisher: 'not a handle',
      settings: { color: 'chartreuse', volume: 3 },
      appUrl: 'http://example.com',
      banner: 'banner.gif',
      sizing: { width: 10 },
      colour: 'teal',
    })
    const error = await source().catch((e: unknown) => e as Error)
    expect(error).toBeInstanceOf(Error)
    const message = (error as Error).message
    for (const problem of [
      'unknown field "colour"',
      '"name" is required',
      '"publisher" must be',
      'setting "color" must be one of',
      'unknown setting "volume"',
      '"appUrl" must be',
      '"banner" must be a .png',
      '"sizing.width" must be',
    ]) {
      expect(message).toContain(problem)
    }
  })
})
