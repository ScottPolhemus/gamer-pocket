import { describe, expect, it, vi } from 'vitest'

import { blobCid, blobSha256, fetchBlob, isDid, resolvePds } from '../../src/player/atproto.ts'

// A real blob: its CID, as a PDS reported it, and the SHA-256 of its bytes.
const CID = 'bafkreiaihtwfr2d6mjfb6drzaze2gubqtst4ymiwxowqfxpsqxpnz2t33u'
const SHA256 = '083cec58e87e624a1f0e390649a350309ca7cc3116bbad02ddf285dedcea7bdd'
const DID = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status })
}

describe('blob CIDs', () => {
  it('are the SHA-256 of the blob', () => {
    expect(blobCid(SHA256)).toBe(CID)
    expect(blobSha256(CID)).toBe(SHA256)
  })

  it('reject other CIDs and digests', () => {
    expect(() => blobCid('xyz')).toThrow()
    // A DAG-CBOR CID (a record's), not a raw blob's.
    expect(blobSha256('bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm')).toBeNull()
    expect(blobSha256('Qm123')).toBeNull()
    expect(blobSha256('b!!')).toBeNull()
  })
})

describe('DIDs', () => {
  it('are plc or web', () => {
    expect(isDid(DID)).toBe(true)
    expect(isDid('did:web:example.com')).toBe(true)
    expect(isDid('did:plc:short')).toBe(false)
    expect(isDid('alice.example.com')).toBe(false)
    expect(isDid('did:plc:ewvi7nxzyoun6zhxrhs64oiz/../x')).toBe(false)
  })

  it('resolve to their data server', async () => {
    const fetchFn = vi.fn((url: string) => {
      expect(url).toBe(`https://plc.directory/${DID}`)
      return Promise.resolve(
        jsonResponse({
          service: [
            {
              id: '#atproto_pds',
              type: 'AtprotoPersonalDataServer',
              serviceEndpoint: 'https://pds.example.com/',
            },
          ],
        }),
      )
    })
    expect(await resolvePds(DID, fetchFn as unknown as typeof fetch)).toBe(
      'https://pds.example.com',
    )
  })

  it('resolve did:web through the domain', async () => {
    const fetchFn = vi.fn((url: string) => {
      expect(url).toBe('https://example.com/.well-known/did.json')
      return Promise.resolve(
        jsonResponse({
          service: [
            {
              id: 'did:web:example.com#atproto_pds',
              type: 'AtprotoPersonalDataServer',
              serviceEndpoint: 'https://pds.example.com',
            },
          ],
        }),
      )
    })
    expect(await resolvePds('did:web:example.com', fetchFn as unknown as typeof fetch)).toBe(
      'https://pds.example.com',
    )
  })

  it('need an https data server', async () => {
    const fetchFn = () =>
      Promise.resolve(
        jsonResponse({
          service: [
            {
              id: '#atproto_pds',
              type: 'AtprotoPersonalDataServer',
              serviceEndpoint: 'http://pds.example.com',
            },
          ],
        }),
      )
    await expect(resolvePds(DID, fetchFn as unknown as typeof fetch)).rejects.toThrow(
      /no data server/,
    )
  })
})

it('downloads blobs from the data server', async () => {
  const urls: string[] = []
  const fetchFn = (url: string) => {
    urls.push(url)
    return Promise.resolve(
      url.startsWith('https://plc.directory/')
        ? jsonResponse({
            service: [
              {
                id: '#atproto_pds',
                type: 'AtprotoPersonalDataServer',
                serviceEndpoint: 'https://pds.example.com',
              },
            ],
          })
        : new Response(Uint8Array.of(1, 2, 3)),
    )
  }
  expect(await fetchBlob(DID, CID, fetchFn as unknown as typeof fetch)).toEqual(
    Uint8Array.of(1, 2, 3),
  )
  expect(urls[1]).toBe(
    `https://pds.example.com/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(DID)}&cid=${CID}`,
  )
})
