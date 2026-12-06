import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'

/**
 * A local stand-in for a web tiles host, to try a built tile: a page that
 * shows the tile in a sandboxed iframe on another origin, with the
 * sandbox and headers the tiles spec (https://dasl.ing/tiles.html) gives
 * tiles, and the link protocol (tp-link) for "Continue in Gamer Pocket".
 */

const SANDBOX = 'allow-downloads allow-forms allow-modals allow-same-origin allow-scripts'

/** Headers every tile resource gets (from the spec). */
const TILE_HEADERS: Record<string, string> = {
  'content-security-policy': [
    "default-src 'self' blob: data:",
    "script-src 'self' blob: data: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
    "connect-src 'self' blob: data:",
    "frame-src 'self' blob: data:",
    "form-action 'self'",
    "manifest-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; '),
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'origin-agent-cluster': '?1',
  'permissions-policy': 'interest-cohort=(), browsing-topics=()',
  'x-content-type-options': 'nosniff',
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}

/** The link protocol module hosts provide to tiles. */
const LINK_MODULE = `
let next = 1
const pending = new Map()
addEventListener('message', ({ data }) => {
  if (data?.action !== 'tiles-protocol-down-link-result') return
  pending.get(data.payload?.id)?.(data.payload)
  pending.delete(data.payload?.id)
})
export function openLink(url) {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) return Promise.reject(new TypeError('Relative URL'))
  const id = next++
  return new Promise((resolve) => {
    pending.set(id, ({ opened }) => resolve({ opened: !!opened }))
    parent.postMessage({ action: 'tiles-protocol-up-link-open', payload: { id, url } }, '*')
  })
}
`

/** Runtimes send clicks on links that leave the tile to the host (tp-link). */
const LINK_INTERCEPT = `<script>
addEventListener('click', (event) => {
  const a = event.target instanceof Element && event.target.closest('a[href]')
  if (!a || a.hasAttribute('download') || new URL(a.href).origin === location.origin) return
  event.preventDefault()
  parent.postMessage({ action: 'tiles-protocol-up-link-open', payload: { url: a.href } }, '*')
}, true)
</script>`

function hostPage(tileUrl: string, width: number, height: number, title: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Tile preview: ${title.replace(/</g, '&lt;')}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; gap: 1rem;
         font: 14px system-ui, sans-serif; background: #eee; color: #333; }
  iframe { border: 0; border-radius: 12px; box-shadow: 0 4px 24px #0003; background: white; }
  p { margin: 0; }
</style>
</head>
<body>
<iframe src="${tileUrl}" sandbox="${SANDBOX}" width="${String(width)}" height="${String(height)}" title="${title.replace(/"/g, '&quot;')}"></iframe>
<p>A local tile host: links the tile opens are logged here and opened in a new tab.</p>
<script>
  window.openedLinks = []
  addEventListener('message', (event) => {
    const { action, payload } = event.data ?? {}
    if (action !== 'tiles-protocol-up-link-open') return
    let opened = false
    try {
      const url = new URL(payload.url)
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        window.openedLinks.push(url.href)
        window.open(url.href, '_blank', 'noopener')
        opened = true
      }
    } catch {}
    if (payload.id !== undefined) {
      event.source.postMessage({ action: 'tiles-protocol-down-link-result', payload: { id: payload.id, opened } }, '*')
    }
  })
</script>
</body>
</html>`
}

export interface PreviewOptions {
  dir: string
  /** The host page's port; the tile is served on the next one, on another origin. */
  port: number
  width: number
  height: number
  title: string
}

/** Serves the host page on localhost:port and the tile on 127.0.0.1:port+1. */
export async function servePreview(
  options: PreviewOptions,
): Promise<{ hostUrl: string; close: () => void }> {
  const tilePort = options.port + 1
  const tileOrigin = `http://127.0.0.1:${String(tilePort)}`
  const hostUrl = `http://localhost:${String(options.port)}/`
  const root = normalize(options.dir + sep)

  const tileServer = createServer((request, response) => {
    void (async () => {
      const path = new URL(request.url ?? '/', tileOrigin).pathname
      if (path === '/.well-known/web-tiles/link.js') {
        response.writeHead(200, { ...TILE_HEADERS, 'content-type': 'text/javascript' })
        response.end(LINK_MODULE)
        return
      }
      const file = normalize(join(root, path === '/' ? 'index.html' : decodeURIComponent(path)))
      if (!file.startsWith(root) || file.endsWith('manifest.json')) {
        response.writeHead(404, TILE_HEADERS).end()
        return
      }
      try {
        let body: Buffer | string = await readFile(file)
        const type = TYPES[extname(file)] ?? 'application/octet-stream'
        if (type.startsWith('text/html')) {
          body = body.toString('utf8').replace('<head>', `<head>${LINK_INTERCEPT}`)
        }
        response.writeHead(200, {
          ...TILE_HEADERS,
          'content-type': type,
          'cache-control': 'no-store',
        })
        response.end(body)
      } catch {
        response.writeHead(404, TILE_HEADERS).end()
      }
    })()
  })

  const hostServer = createServer((_, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end(hostPage(`${tileOrigin}/`, options.width, options.height, options.title))
  })

  const listen = (server: Server, port: number, host: string) =>
    new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, host, resolve)
    })
  await listen(tileServer, tilePort, '127.0.0.1')
  await listen(hostServer, options.port, 'localhost')
  return {
    hostUrl,
    close: () => {
      tileServer.close()
      hostServer.close()
    },
  }
}
