/**
 * Writes a tile config for the test ROM (and the ROM) into a directory, for
 * the tile end-to-end tests:
 *
 *   node tests/fixtures/testTile.ts <dir> <appUrl>
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { makeTestRom } from './testRom.ts'

/** A made-up account; the e2e tests answer for its directory entry and data server. */
export const TEST_PUBLISHER = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
export const TEST_PDS = 'https://pds.example.test'
export const TEST_TILE_NAME = 'Test Tile'

export async function writeTestTile(dir: string, appUrl: string): Promise<string> {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'test.gb'), makeTestRom())
  const config = {
    name: TEST_TILE_NAME,
    description: 'The Gamer Pocket test ROM, as a web tile.',
    rom: 'test.gb',
    license: 'Public domain',
    publisher: TEST_PUBLISHER,
    appUrl,
    // No LCD grid, so screen colours are exact; teal shows the settings are baked in.
    settings: { color: 'teal', screenFilter: 'none' },
    banner: { seconds: 1, press: [{ at: 0.2, buttons: ['b'] }] },
  }
  const path = join(dir, 'tile.json')
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`)
  return path
}

if (import.meta.url === `file://${process.argv[1] ?? ''}`) {
  const [dir, appUrl] = process.argv.slice(2)
  if (!dir || !appUrl) throw new Error('Usage: node tests/fixtures/testTile.ts <dir> <appUrl>')
  console.log(await writeTestTile(dir, appUrl))
}
