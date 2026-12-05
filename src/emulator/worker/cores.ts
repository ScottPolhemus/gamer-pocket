import { WasmCore } from '../cores/WasmCore.ts'
import type { CoreId, EmulatorCore } from '../types.ts'

/**
 * Where each core's module lives. Each is fetched (and cached by the service
 * worker) only when first used.
 */
const CORE_URLS: Record<CoreId, () => Promise<string>> = {
  binjgb: async () => (await import('../cores/binjgb.wasm?url')).default,
  mgba: async () => (await import('../cores/mgba.wasm?url')).default,
}

export async function createCore(
  id: CoreId,
  { sampleRate }: { sampleRate: number },
): Promise<EmulatorCore> {
  const url = await CORE_URLS[id]()
  const module = await WebAssembly.compileStreaming(fetch(url))
  return WasmCore.create(id, module, { sampleRate })
}
