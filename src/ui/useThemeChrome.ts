import { useEffect } from 'react'

import type { ThemeColor } from '../settings/settings.ts'

/** Renders the home-screen icon (four buttons on the theme colour) as a PNG. */
function renderAppIcon(color: ThemeColor): string {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.fillStyle = color
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = '#000'
  for (const [x, y] of [
    [256, 108],
    [108, 256],
    [404, 256],
    [256, 404],
  ] as const) {
    ctx.beginPath()
    ctx.arc(x, y, 80, 0, Math.PI * 2)
    ctx.fill()
  }
  return canvas.toDataURL('image/png')
}

function upsertHeadElement(
  tag: 'link' | 'meta',
  selector: string,
  attributes: Record<string, string>,
): void {
  let element = document.head.querySelector(selector)
  if (!element) {
    element = document.createElement(tag)
    document.head.append(element)
  }
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
}

/** Applies the theme colour to the page, browser UI and home-screen icon. */
export function applyThemeColor(color: ThemeColor): void {
  document.documentElement.style.setProperty('--theme', color)
  upsertHeadElement('meta', 'meta[name="theme-color"]', { name: 'theme-color', content: color })
}

export function useThemeChrome(color: ThemeColor): void {
  useEffect(() => {
    applyThemeColor(color)
    upsertHeadElement('link', 'link[rel="apple-touch-icon"]', {
      rel: 'apple-touch-icon',
      href: renderAppIcon(color),
    })
  }, [color])
}
