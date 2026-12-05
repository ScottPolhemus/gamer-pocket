import { useEffect } from 'react'

import type { ThemeColor } from '../settings/settings.ts'

/**
 * Renders the home-screen icon (four buttons on the theme colour) as a PNG.
 *
 * In dark (and tinted) home-screen mode iOS restyles icons that have no dark
 * variant: when the icon is a flat fill behind a shape, it treats the fill as
 * background, drops it and puts the shape on its own dark plate — which leaves
 * our black buttons on black. Shading the fill with a gradient keeps iOS from
 * reading it as a removable background, so the theme colour survives.
 */
function renderAppIcon(color: ThemeColor): string {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.fillStyle = color
  ctx.fillRect(0, 0, size, size)
  // Light from the top-left, shade toward the bottom-right.
  const shade = ctx.createLinearGradient(0, 0, size, size)
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.22)')
  shade.addColorStop(0.5, 'rgba(255, 255, 255, 0)')
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.28)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, size, size)
  for (const [x, y] of [
    [256, 108],
    [108, 256],
    [404, 256],
    [256, 404],
  ] as const) {
    ctx.beginPath()
    ctx.arc(x, y, 80, 0, Math.PI * 2)
    ctx.fillStyle = '#000'
    ctx.fill()
    // A faint rim keeps the buttons readable even if iOS still darkens the icon.
    ctx.lineWidth = 6
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)'
    ctx.stroke()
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
