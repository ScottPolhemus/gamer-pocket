/**
 * Just enough AT Protocol to download a ROM that a web tile was published
 * with: tiles' resources are blobs in the publisher's repository, and a
 * blob's CID is the SHA-256 of its bytes, which is the app's game id.
 */

/** CIDv1 header of a blob: version 1, the raw codec, a 32-byte SHA-256. */
const BLOB_CID_PREFIX = [0x01, 0x55, 0x12, 0x20] as const
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

function base32Encode(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += BASE32.charAt((value >>> (bits - 5)) & 31)
      bits -= 5
    }
  }
  if (bits > 0) output += BASE32.charAt((value << (5 - bits)) & 31)
  return output
}

function base32Decode(text: string): Uint8Array<ArrayBuffer> | null {
  let bits = 0
  let value = 0
  const output: number[] = []
  for (const char of text) {
    const index = BASE32.indexOf(char)
    if (index < 0) return null
    value = ((value << 5) | index) & 0xffff
    bits += 5
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Uint8Array.from(output)
}

/** The CID (base32, as AT Protocol writes it) of a blob with this SHA-256. */
export function blobCid(sha256Hex: string): string {
  if (!/^[0-9a-f]{64}$/.test(sha256Hex)) throw new Error('Not a SHA-256 digest')
  const digest = Uint8Array.from(sha256Hex.match(/../g) ?? [], (pair) => parseInt(pair, 16))
  return `b${base32Encode(Uint8Array.from([...BLOB_CID_PREFIX, ...digest]))}`
}

/** The SHA-256 (hex) a blob CID addresses, or null if it isn't a raw SHA-256 CID. */
export function blobSha256(cid: string): string | null {
  if (!cid.startsWith('b')) return null
  const bytes = base32Decode(cid.slice(1))
  if (bytes?.length !== BLOB_CID_PREFIX.length + 32) return null
  if (BLOB_CID_PREFIX.some((byte, i) => bytes[i] !== byte)) return null
  return Array.from(bytes.subarray(BLOB_CID_PREFIX.length), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}

export function isDid(value: string): boolean {
  return /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%-]+(:[a-zA-Z0-9._%-]+)*)$/.test(value)
}

interface DidDocument {
  service?: { id?: string; type?: string; serviceEndpoint?: unknown }[]
}

/** The personal data server (PDS) that hosts a DID's repository. */
export async function resolvePds(did: string, fetchFn: typeof fetch = fetch): Promise<string> {
  if (!isDid(did)) throw new Error(`Not a DID: ${did}`)
  const url = did.startsWith('did:plc:')
    ? `https://plc.directory/${did}`
    : `https://${decodeURIComponent(did.slice('did:web:'.length).split(':')[0] ?? '')}/.well-known/did.json`
  const response = await fetchFn(url)
  if (!response.ok) throw new Error(`Couldn't look up ${did} (${String(response.status)})`)
  const doc = (await response.json()) as DidDocument
  const pds = doc.service?.find(
    (service) =>
      service.id?.endsWith('#atproto_pds') && service.type === 'AtprotoPersonalDataServer',
  )?.serviceEndpoint
  if (typeof pds !== 'string' || !pds.startsWith('https://')) {
    throw new Error(`${did} has no data server`)
  }
  return pds.replace(/\/+$/, '')
}

/** Downloads a blob from the repository of `did`. */
export async function fetchBlob(
  did: string,
  cid: string,
  fetchFn: typeof fetch = fetch,
): Promise<Uint8Array<ArrayBuffer>> {
  const pds = await resolvePds(did, fetchFn)
  const params = new URLSearchParams({ did, cid })
  const response = await fetchFn(`${pds}/xrpc/com.atproto.sync.getBlob?${params.toString()}`)
  if (!response.ok) throw new Error(`Download failed (${String(response.status)})`)
  return new Uint8Array(await response.arrayBuffer())
}
