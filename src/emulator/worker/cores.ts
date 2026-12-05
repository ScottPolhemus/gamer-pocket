import binjgbUrl from '../cores/binjgb.wasm?url'
import mgbaUrl from '../cores/mgba.wasm?url'
import sameboyUrl from '../cores/sameboy.wasm?url'
import { WasmCore } from '../cores/WasmCore.ts'
import type { CoreId, EmulatorCore } from '../types.ts'

/**
 * Where each core's module lives. A module is only downloaded (and cached by
 * the service worker) when its core is first used; the URLs are plain
 * strings, so this costs no extra round trip.
 */
const CORE_URLS: Record<CoreId, string> = {
  sameboy: sameboyUrl,
  binjgb: binjgbUrl,
  mgba: mgbaUrl,
}

export async function createCore(
  id: CoreId,
  { sampleRate }: { sampleRate: number },
): Promise<EmulatorCore> {
  const module = await WebAssembly.compileStreaming(fetch(CORE_URLS[id]))
  return WasmCore.create(id, module, { sampleRate })
}
