import { describe, expect, it } from 'vitest'

import {
  decodeSaveFile,
  encodeSaveFile,
  fromBase64Url,
  InvalidSaveError,
  isSaveFile,
  toBase64Url,
  type SaveBundle,
} from '../../src/player/saveFile.ts'

const bytes = (...values: number[]) => Uint8Array.from(values)

const BUNDLE: SaveBundle = {
  gameId: 'ab'.repeat(32),
  title: 'Tobu Tobu Girl',
  saveRam: bytes(1, 2, 3, 4),
  state: {
    coreId: 'sameboy',
    data: Uint8Array.from({ length: 5000 }, (_, i) => i % 251),
    screenshot: bytes(0x89, 0x50, 0x4e, 0x47),
    savedAt: 1_700_000_000_000,
  },
  rom: { did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', cid: 'bafkreiexample' },
}

describe('save files', () => {
  it('round-trip a full save', async () => {
    const file = await encodeSaveFile(BUNDLE)
    expect(isSaveFile(file)).toBe(true)
    expect(await decodeSaveFile(file)).toEqual(BUNDLE)
  })

  it('round-trip a save with only some parts', async () => {
    const bundle: SaveBundle = { ...BUNDLE, saveRam: null, state: null, rom: null }
    expect(await decodeSaveFile(await encodeSaveFile(bundle))).toEqual(bundle)
  })

  it('are compressed', async () => {
    const bundle = { ...BUNDLE, saveRam: new Uint8Array(32 * 1024) }
    expect((await encodeSaveFile(bundle)).length).toBeLessThan(2000)
  })

  it('tell battery saves apart', () => {
    expect(isSaveFile(new Uint8Array(8192))).toBe(false)
  })

  it('reject damaged or unknown files', async () => {
    const file = await encodeSaveFile(BUNDLE)
    await expect(decodeSaveFile(new Uint8Array(8192))).rejects.toThrow(InvalidSaveError)
    await expect(decodeSaveFile(file.slice(0, 20))).rejects.toThrow(InvalidSaveError)
    const newer = file.slice()
    newer[6] = 2
    await expect(decodeSaveFile(newer)).rejects.toThrow(/newer version/)
  })

  it('reject headers that would read past the file', async () => {
    const header = new TextEncoder().encode(
      JSON.stringify({
        gameId: BUNDLE.gameId,
        title: 'x',
        rom: null,
        state: null,
        sections: { saveRam: 100, state: 0, screenshot: 0 },
      }),
    )
    const body = new Uint8Array([header.length, 0, 0, 0, ...header, 1, 2, 3])
    const compressed = new Uint8Array(
      await new Response(
        new Blob([body]).stream().pipeThrough(new CompressionStream('deflate-raw')),
      ).arrayBuffer(),
    )
    const file = new Uint8Array([...new TextEncoder().encode('GPSAVE'), 1, ...compressed])
    await expect(decodeSaveFile(file)).rejects.toThrow(/damaged/)
  })
})

describe('base64url', () => {
  it('round-trips every byte value', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i)
    const text = toBase64Url(all)
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(fromBase64Url(text)).toEqual(all)
  })

  it('handles large inputs', () => {
    const large = Uint8Array.from({ length: 200_000 }, (_, i) => (i * 7) % 256)
    expect(fromBase64Url(toBase64Url(large))).toEqual(large)
  })

  it('rejects other characters', () => {
    expect(() => fromBase64Url('abc+/=')).toThrow(InvalidSaveError)
  })
})
