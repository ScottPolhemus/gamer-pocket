import { fromBase64Url, toBase64Url } from './saveFile.ts'

/**
 * "Continue in Gamer Pocket": a web tile opens the app with the player's
 * full save file in the link's fragment, which browsers never send to the
 * server. The app takes it from there (see PlayerController.continueFrom).
 */
const PARAM = 'continue'

export function handoffUrl(appUrl: string, saveFile: Uint8Array): string {
  const url = new URL(appUrl)
  url.hash = `${PARAM}=${toBase64Url(saveFile)}`
  return url.href
}

/**
 * The save file in the page's link, if it was opened by a handoff. It's
 * removed from the address (and history), so reloading doesn't import it
 * again.
 */
export function takeHandoff(
  location: Pick<Location, 'hash' | 'pathname' | 'search'> = window.location,
  history: Pick<History, 'replaceState'> = window.history,
): Uint8Array<ArrayBuffer> | null {
  const params = new URLSearchParams(location.hash.replace(/^#/, ''))
  const value = params.get(PARAM)
  if (value === null) return null
  history.replaceState(null, '', location.pathname + location.search)
  return fromBase64Url(value)
}
