/**
 * Full save files (`.gpsave`): a game's battery save and its save state,
 * in one file. They move a game between the app and its web tiles, as a
 * download or inside a "Continue in Gamer Pocket" link (see handoff.ts).
 *
 * Layout: the magic bytes "GPSAVE", a format version byte, then the rest
 * compressed with raw DEFLATE: a little-endian u32 header length, the
 * header (JSON), and the header's sections back to back.
 */

/** Where the game's ROM can be downloaded: a blob in an AT Protocol repository. */
export interface RomSource {
  /** The DID of the repository (account) that holds the blob. */
  did: string
  /** The blob's CID. Its digest is the ROM's SHA-256 (the game id). */
  cid: string
}

export interface SavedState {
  /** The core that saved the state (see EmulatorCore.id). */
  coreId: string
  data: Uint8Array<ArrayBuffer>
  /** PNG of the screen when the state was saved. */
  screenshot: Uint8Array<ArrayBuffer>
  savedAt: number
}

export interface SaveBundle {
  /** SHA-256 of the ROM (hex): the game id. */
  gameId: string
  title: string
  /** Battery-backed cartridge RAM, if the game has any yet. */
  saveRam: Uint8Array<ArrayBuffer> | null
  state: SavedState | null
  rom: RomSource | null
}

export class InvalidSaveError extends Error {
  override name = 'InvalidSaveError'
}

const MAGIC = new TextEncoder().encode('GPSAVE')
const VERSION = 1
export const SAVE_FILE_EXTENSION = '.gpsave'

interface Header {
  gameId: string
  title: string
  rom: RomSource | null
  state: { coreId: string; savedAt: number } | null
  /** Byte lengths of the sections that follow the header, in this order. */
  sections: { saveRam: number; state: number; screenshot: number }
}

/** Whether `bytes` start like a full save file (as opposed to a `.sav`). */
export function isSaveFile(bytes: Uint8Array): boolean {
  return MAGIC.every((byte, i) => bytes[i] === byte)
}

export async function encodeSaveFile(bundle: SaveBundle): Promise<Uint8Array<ArrayBuffer>> {
  const saveRam = bundle.saveRam ?? new Uint8Array(0)
  const state = bundle.state?.data ?? new Uint8Array(0)
  const screenshot = bundle.state?.screenshot ?? new Uint8Array(0)
  const header: Header = {
    gameId: bundle.gameId,
    title: bundle.title,
    rom: bundle.rom,
    state: bundle.state ? { coreId: bundle.state.coreId, savedAt: bundle.state.savedAt } : null,
    sections: { saveRam: saveRam.length, state: state.length, screenshot: screenshot.length },
  }
  const json = new TextEncoder().encode(JSON.stringify(header))
  const length = new Uint8Array(4)
  new DataView(length.buffer).setUint32(0, json.length, true)
  const body = await compress(concat([length, json, saveRam, state, screenshot]))
  return concat([MAGIC, Uint8Array.of(VERSION), body])
}

export async function decodeSaveFile(bytes: Uint8Array): Promise<SaveBundle> {
  if (!isSaveFile(bytes)) throw new InvalidSaveError("That isn't a Gamer Pocket save file.")
  if (bytes[MAGIC.length] !== VERSION) {
    throw new InvalidSaveError('That save file is from a newer version of Gamer Pocket.')
  }
  let body: Uint8Array<ArrayBuffer>
  try {
    body = await decompress(bytes.subarray(MAGIC.length + 1))
  } catch {
    throw new InvalidSaveError('That save file is damaged.')
  }

  const view = new DataView(body.buffer, body.byteOffset, body.byteLength)
  const headerLength = body.length >= 4 ? view.getUint32(0, true) : Infinity
  let header: Header
  try {
    header = parseHeader(new TextDecoder().decode(body.subarray(4, 4 + headerLength)))
  } catch {
    throw new InvalidSaveError('That save file is damaged.')
  }

  let offset = 4 + headerLength
  const take = (length: number): Uint8Array<ArrayBuffer> => {
    if (offset + length > body.length) throw new InvalidSaveError('That save file is damaged.')
    const section = body.slice(offset, offset + length)
    offset += length
    return section
  }
  const saveRam = take(header.sections.saveRam)
  const state = take(header.sections.state)
  const screenshot = take(header.sections.screenshot)

  return {
    gameId: header.gameId,
    title: header.title,
    rom: header.rom,
    saveRam: saveRam.length ? saveRam : null,
    state:
      header.state && state.length
        ? { coreId: header.state.coreId, savedAt: header.state.savedAt, data: state, screenshot }
        : null,
  }
}

function parseHeader(json: string): Header {
  const value = JSON.parse(json) as Partial<Header> | null
  const sections = value?.sections
  const lengthsOk =
    !!sections &&
    [sections.saveRam, sections.state, sections.screenshot].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  const romOk =
    value?.rom === null ||
    (typeof value?.rom?.did === 'string' && typeof value.rom.cid === 'string')
  const stateOk =
    value?.state === null ||
    (typeof value?.state?.coreId === 'string' && typeof value.state.savedAt === 'number')
  if (
    !value ||
    typeof value.gameId !== 'string' ||
    !/^[0-9a-f]{64}$/.test(value.gameId) ||
    typeof value.title !== 'string' ||
    !lengthsOk ||
    !romOk ||
    !stateOk
  ) {
    throw new Error('Invalid header')
  }
  return value as Header
}

function concat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

async function pipe(
  data: Uint8Array,
  stream: GenericTransformStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const output = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(output).arrayBuffer())
}

function compress(data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return pipe(data, new CompressionStream('deflate-raw'))
}

function decompress(data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return pipe(data, new DecompressionStream('deflate-raw'))
}

// --- base64url (for links) --------------------------------------------------

export function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new InvalidSaveError('That link is damaged.')
  const base64 = text.replaceAll('-', '+').replaceAll('_', '/')
  let binary: string
  try {
    binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  } catch {
    throw new InvalidSaveError('That link is damaged.')
  }
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}
