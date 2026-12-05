import type { CoreFactory } from '../types.ts'
import { BinjgbCore } from '../binjgb/BinjgbCore.ts'
import binjgbWasmUrl from '../binjgb/binjgb.wasm?url'

/** The emulator core used by the app. Swap this to try a different core. */
export const createCore: CoreFactory = async ({ sampleRate }) => {
  const module = await WebAssembly.compileStreaming(fetch(binjgbWasmUrl))
  return BinjgbCore.create(module, { sampleRate })
}
