/**
 * Emulation speed and startup benchmark in Node (V8, like Chromium).
 *
 *   npm run bench               # all cores and ROMs
 *   npm run bench -- --json out.json
 */
import { readFile, writeFile } from 'node:fs/promises'

import { CORE_IDS, measure, ROMS, startCore, testRom, type RunStats } from './workload.ts'

const ROOT = new URL('../', import.meta.url)
const RUNS = 5
const WARMUP_FRAMES = 300
const FRAMES = 1800

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

const results = []
for (const rom of ROMS) {
  const romBytes = rom.path ? new Uint8Array(await readFile(new URL(rom.path, ROOT))) : testRom()
  for (const coreId of CORE_IDS) {
    const wasm = await readFile(new URL(`src/emulator/cores/${coreId}.wasm`, ROOT))
    const runs: RunStats[] = []
    const startups = []
    for (let run = 0; run < RUNS; run++) {
      const { core, startup } = await startCore(coreId, wasm, romBytes)
      startups.push(startup)
      runs.push(measure(core, WARMUP_FRAMES, FRAMES))
      core.unload()
    }
    // The run with the median mean frame time.
    const stats = [...runs].sort((a, b) => a.meanMs - b.meanMs)[Math.floor(RUNS / 2)]
    if (!stats) continue
    const result = {
      rom: rom.id,
      core: coreId,
      ...stats,
      compileMs: median(startups.map((s) => s.compileMs)),
      instantiateMs: median(startups.map((s) => s.instantiateMs)),
      firstFrameMs: median(startups.map((s) => s.firstFrameMs)),
    }
    results.push(result)
    console.log(
      `${rom.id.padEnd(11)} ${coreId.padEnd(7)} ` +
        `mean ${result.meanMs.toFixed(3)} ms  p99 ${result.p99Ms.toFixed(3)} ms  ` +
        `${result.speed.toFixed(0)}x real time  ` +
        `(compile ${result.compileMs.toFixed(1)} ms, start ${result.instantiateMs.toFixed(1)} ms, ` +
        `1st frame ${result.firstFrameMs.toFixed(1)} ms)`,
    )
  }
}

const jsonIndex = process.argv.indexOf('--json')
const jsonPath = jsonIndex >= 0 ? process.argv[jsonIndex + 1] : undefined
if (jsonPath) {
  await writeFile(
    jsonPath,
    JSON.stringify({ runtime: `Node ${process.version}`, results }, null, 2),
  )
}
