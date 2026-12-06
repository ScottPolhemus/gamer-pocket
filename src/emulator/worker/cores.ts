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
  const response = await fetch(CORE_URLS[id])
  if (!response.ok) throw new Error(`Couldn't download the ${id} core (${String(response.status)})`)
  // Streaming compilation needs the WebAssembly MIME type, which not every
  // host sends (e.g. web tiles' resources, typed by their publisher).
  const module = response.headers.get('content-type')?.startsWith('application/wasm')
    ? await WebAssembly.compileStreaming(response)
    : await WebAssembly.compile(await response.arrayBuffer())
  return WasmCore.create(id, module, { sampleRate })
}
