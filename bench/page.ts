/**
 * Benchmark page, driven by bench/browser.ts through Playwright. Exposes:
 *
 * - runSpeed(): the emulation workload (bench/workload.ts) in a Worker, as
 *   the app runs it.
 * - loadCore(): a cold load of one core as the app does it: streaming
 *   download and compile, instantiate, load a ROM and run the first frame.
 */
import { WasmCore } from '../src/emulator/cores/WasmCore.ts'
import type { CoreId } from '../src/emulator/types.ts'
import type { RunStats } from './workload.ts'
import { FRAME_SECONDS, SAMPLE_RATE, testRom } from './workload.ts'

export interface SpeedResult extends RunStats {
  compileMs: number
  instantiateMs: number
  firstFrameMs: number
}

export interface LoadResult {
  /** fetch() to compiled module (download and compile overlap). */
  downloadCompileMs: number
  /** Instantiate, load ROM, power on. */
  startMs: number
  firstFrameMs: number
  totalMs: number
  transferBytes: number
}

declare global {
  interface Window {
    runSpeed(core: CoreId, romPath: string | null): Promise<SpeedResult>
    loadCore(core: CoreId): Promise<LoadResult>
  }
}

window.runSpeed = (core, romPath) =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./speed.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<SpeedResult | { error: string }>) => {
      worker.terminate()
      if ('error' in event.data) reject(new Error(event.data.error))
      else resolve(event.data)
    }
    worker.postMessage({ core, romPath })
  })

window.loadCore = async (core) => {
  const url = `/src/emulator/cores/${core}.wasm?br`
  const start = performance.now()
  const module = await WebAssembly.compileStreaming(fetch(url, { cache: 'no-store' }))
  const compiled = performance.now()
  const instance = await WasmCore.create(core, module, { sampleRate: SAMPLE_RATE })
  instance.loadRom(testRom())
  const started = performance.now()
  instance.advance(FRAME_SECONDS)
  instance.takeAudio()
  const end = performance.now()
  const entry = performance.getEntriesByName(new URL(url, location.href).href).at(-1) as
    PerformanceResourceTiming | undefined
  return {
    downloadCompileMs: compiled - start,
    startMs: started - compiled,
    firstFrameMs: end - started,
    totalMs: end - start,
    transferBytes: entry?.encodedBodySize ?? 0,
  }
}
