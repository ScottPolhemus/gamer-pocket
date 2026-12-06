import { copyFile, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { extname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import react from '@vitejs/plugin-react'
import { build, type Plugin } from 'vite'

import type { TileConfig } from '../../src/config.ts'
import { parseCartridgeHeader } from '../../src/emulator/cartridge.ts'
import { blobCid } from '../../src/player/atproto.ts'
import { THEME_COLORS } from '../../src/settings/schema.ts'
import { resolvePublisher, type TileSource } from './config.ts'
import { captureScreen, renderBanner, renderIcon, THEME_RGB } from './images.ts'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/**
 * Leaves out the cores a tile doesn't use (all but SameBoy), so they aren't
 * published with it: their module URLs become empty strings.
 */
function onlySameBoy(): Plugin {
  const STUB = '\0gamer-pocket:no-core'
  return {
    name: 'gamer-pocket:only-sameboy',
    enforce: 'pre',
    resolveId(source) {
      return /\/(binjgb|mgba)\.wasm\?url$/.test(source) ? STUB : null
    },
    load(id) {
      return id === STUB ? 'export default ""' : null
    },
  }
}

const hex = (rgb: readonly number[]) =>
  `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c,
  )

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort()
}

export interface BuiltTile {
  outDir: string
  /** Each published file (its path in the tile) and its size. */
  files: { path: string; size: number }[]
  config: TileConfig
}

/**
 * Builds a tile into `outDir`: the player (with SameBoy only), the ROM, an
 * icon and card banner, and the manifest (manifest.json) that `atile`
 * publishes it with.
 */
export async function buildTile(source: TileSource, outDir: string): Promise<BuiltTile> {
  const rom = new Uint8Array(await readFile(source.romPath))
  const header = parseCartridgeHeader(rom)
  const id = Buffer.from(await crypto.subtle.digest('SHA-256', rom)).toString('hex')
  const publisher = await resolvePublisher(source.publisher)
  const romFile = `game${header.cgb === 'none' ? '.gb' : '.gbc'}`

  const config: TileConfig = {
    game: { id, title: source.name, license: source.license },
    romUrl: romFile,
    romSource: { did: publisher, cid: blobCid(id) },
    appUrl: source.appUrl,
    settings: source.settings,
    frameBlending: source.frameBlending,
  }

  await rm(outDir, { recursive: true, force: true })
  await build({
    configFile: false,
    root: ROOT,
    base: './',
    publicDir: false,
    logLevel: 'warn',
    define: { __TILE__: JSON.stringify(config) },
    plugins: [react(), onlySameBoy()],
    worker: { format: 'es', plugins: () => [onlySameBoy()] },
    build: {
      outDir,
      emptyOutDir: true,
      target: 'es2023',
      // Tiles can't load workers or worklets from data: URLs; keep every asset a file.
      assetsInlineLimit: 0,
      rolldownOptions: { input: join(ROOT, 'tile.html') },
    },
  })

  // The page is the tile's root (atile serves index.html at /).
  const color = THEME_RGB[source.settings.color]
  const html = (await readFile(join(outDir, 'tile.html'), 'utf8'))
    .replace('<title>Gamer Pocket</title>', `<title>${escapeHtml(source.name)}</title>`)
    .replace('content="#663399"', `content="${hex(color)}"`)
    .replace(
      /<meta name="description" content="[^"]*"/,
      `<meta name="description" content="${escapeHtml(source.description)}"`,
    )
    .replace('</head>', '  <link rel="icon" href="./icon.png" type="image/png" />\n  </head>')
  await writeFile(join(outDir, 'index.html'), html)
  await rm(join(outDir, 'tile.html'))

  await copyFile(source.romPath, join(outDir, romFile))
  await writeFile(join(outDir, 'icon.png'), renderIcon(source.settings.color))
  let bannerFile: string
  if ('path' in source.banner) {
    bannerFile = `banner${extname(source.banner.path).toLowerCase()}`
    await copyFile(source.banner.path, join(outDir, bannerFile))
  } else {
    bannerFile = 'banner.png'
    const wasm = (await listFiles(outDir)).find((file) => /sameboy[^/]*\.wasm$/.test(file))
    if (!wasm) throw new Error('The build has no SameBoy module')
    const screen = await captureScreen(rom, new URL(`file://${join(outDir, wasm)}`), source.banner)
    await writeFile(join(outDir, bannerFile), renderBanner(screen, source.settings.color))
  }
  await writeFile(join(outDir, 'credits.txt'), credits(source))

  const files = await listFiles(outDir)
  const colorLabel = THEME_COLORS.find(({ value }) => value === source.settings.color)?.label
  const manifest = {
    name: source.name,
    description: source.description,
    categories: ['games'],
    theme_color: hex(color),
    background_color: hex(color),
    icons: [{ src: '/icon.png', sizes: '512x512', purpose: 'any' }],
    screenshots: [
      { src: `/${bannerFile}`, label: `${source.name} in Gamer Pocket (${colorLabel ?? ''})` },
    ],
    sizing: source.sizing,
    // atile guesses each file's type from its name; these it may not know.
    resources: Object.fromEntries(
      files
        .filter((file) => /\.(wasm|gbc?)$/.test(file))
        .map((file) => [
          `/${file}`,
          {
            'content-type': file.endsWith('.wasm')
              ? 'application/wasm'
              : 'application/octet-stream',
          },
        ]),
    ),
  }
  await writeFile(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)

  return {
    outDir,
    config,
    files: await Promise.all(
      files.map(async (path) => ({ path, size: (await stat(join(outDir, path))).size })),
    ),
  }
}

function credits(source: TileSource): string {
  return `${source.name}
License: ${source.license}

Played with Gamer Pocket (${source.appUrl}), running SameBoy.

SameBoy (https://sameboy.github.io):

Expat License

Copyright (c) 2015-2026 Lior Halphon

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

Icons from Material Icons (Apache License 2.0), https://fonts.google.com/icons
`
}
