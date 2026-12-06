/**
 * Builds, previews and publishes web tiles: one game each, with its ROM.
 *
 *   node scripts/tile.ts build tiles/my-game/tile.json [--out dir]
 *   node scripts/tile.ts preview tiles/my-game/tile.json [--port 4180]
 *   node scripts/tile.ts publish tiles/my-game/tile.json
 *
 * See "Web tiles" in README.md.
 */
import { spawn } from 'node:child_process'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { buildTile, ROOT } from './tile/build.ts'
import { DEFAULT_SIZING, loadTileSource } from './tile/config.ts'
import { servePreview } from './tile/host.ts'

const USAGE = `Usage:
  node scripts/tile.ts build <config.json> [--out <dir>]
  node scripts/tile.ts preview <config.json> [--out <dir>] [--port <port>]
  node scripts/tile.ts publish <config.json> [--out <dir>]`

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, port: { type: 'string', default: '4180' } },
})
const [command, configPath] = positionals
if (!command || !configPath || !['build', 'preview', 'publish'].includes(command)) {
  console.error(USAGE)
  process.exit(2)
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`

try {
  const source = await loadTileSource(configPath)
  const outDir = resolve(values.out ?? join(ROOT, 'dist-tiles', source.slug))
  console.log(`Building ${source.name}…`)
  const tile = await buildTile(source, outDir)
  for (const { path, size } of tile.files) console.log(`  ${path.padEnd(48)} ${kb(size)}`)
  const total = tile.files.reduce((sum, { size }) => sum + size, 0)
  console.log(`Built ${outDir} (${kb(total)}; ROM ${tile.config.game.id.slice(0, 12)}…)`)
  console.log(`License: ${source.license}. Only publish ROMs you're free to share.`)

  if (command === 'preview') {
    const { hostUrl } = await servePreview({
      dir: outDir,
      port: Number(values.port),
      width: source.sizing.width ?? DEFAULT_SIZING.width ?? 400,
      height: source.sizing.height ?? DEFAULT_SIZING.height ?? 680,
      title: source.name,
    })
    console.log(`Previewing at ${hostUrl} (Ctrl+C to stop)`)
  } else if (command === 'publish') {
    // atile asks before uploading; sign in first with `npx @dasl/atile login <handle>`.
    // -s keeps publishing this directory to the same record.
    const child = spawn('npx', ['--yes', '@dasl/atile', 'publish', '-s', outDir], {
      stdio: 'inherit',
    })
    const code = await new Promise<number | null>((done) => child.on('close', done))
    process.exitCode = code ?? 1
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
