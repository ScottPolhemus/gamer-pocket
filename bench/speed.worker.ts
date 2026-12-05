/// <reference lib="webworker" />
import type { CoreId } from '../src/emulator/types.ts'
import { measure, startCore, testRom } from './workload.ts'

declare const self: DedicatedWorkerGlobalScope

const WARMUP_FRAMES = 300
const FRAMES = 1800

self.onmessage = async (event: MessageEvent<{ core: CoreId; romPath: string | null }>) => {
  try {
    const { core: id, romPath } = event.data
    const wasm = await (await fetch(`/src/emulator/cores/${id}.wasm`)).arrayBuffer()
    const rom = romPath
      ? new Uint8Array(await (await fetch(`/${romPath}`)).arrayBuffer())
      : testRom()
    const { core, startup } = await startCore(id, wasm, rom)
    const stats = measure(core, WARMUP_FRAMES, FRAMES)
    self.postMessage({ ...stats, ...startup })
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}
