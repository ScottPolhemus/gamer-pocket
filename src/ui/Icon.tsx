import { useId } from 'react'

// Material Icons paths (Apache License 2.0), inlined so the app works offline.
const PATHS = {
  volumeUp:
    'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
  volumeOff:
    'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z',
  settings:
    'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  print:
    'M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z',
  play: 'M8 5v14l11-7z',
  restart:
    'M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z',
  // Drawn for this app; filled even-odd, so inner shapes cut holes.
  // A parchment sheet curved into a backwards S, curling back at the top
  // and forward at the bottom, with a quill writing on it. Projected from
  // a 3D model; the undersides of the curls are drawn lighter.
  quill: [
    // the underside of the top curl
    {
      d: 'M9.88 19.66L9.94 20.06L9.93 20.46L9.91 20.65L9.73 21.18L9.54 21.48L9.3 21.71L8.86 21.94L17.48 19.38L17.78 19.25L18.04 19.04L18.26 18.78L18.42 18.45L18.55 17.9L18.49 17.1Z',
      opacity: 0.45,
    },
    // the face of the sheet, with lines of writing
    'M8.86 21.94L8.38 22L7.88 21.88L7.42 21.59L7.15 21.32L6.83 20.82L6.64 20.24L6.59 19.64L6.69 19.07L6.83 18.74L7.03 18.45L8.07 17.6L8.63 16.93L8.91 16.47L9.22 15.81L9.49 14.9L9.61 14.13L9.72 12.55L9.94 11.62L10.21 10.92L10.56 10.29L11.09 9.6L11.46 9.24L12.14 8.75L12.37 8.5L12.63 8.03L12.74 7.67L12.79 7.29L12.76 6.69L12.61 6.11L12.44 5.74L12.1 5.26L11.67 4.89L11.2 4.65L10.7 4.56L10.22 4.62L18.83 2.07L19.32 2L19.81 2.09L20.29 2.33L20.71 2.7L21.05 3.18L21.29 3.74L21.4 4.33L21.39 4.92L21.24 5.47L20.98 5.94L20.75 6.19L20.08 6.68L19.59 7.17L19.17 7.73L18.75 8.53L18.5 9.24L18.37 9.8L18.27 10.58L18.2 11.77L18.06 12.53L17.83 13.25L17.61 13.75L17.34 14.22L16.92 14.79L16.56 15.16L15.64 15.89L15.44 16.18L15.25 16.7L15.2 17.28L15.3 17.88L15.54 18.44L15.77 18.76L16.18 19.15L16.66 19.38L16.99 19.44L17.48 19.38ZM9.6 16.96L15.63 15.17L15.95 14.76L9.92 16.55ZM10.63 15.07L16.66 13.28L16.81 12.73L10.78 14.52ZM10.95 12.75L16.98 10.96L17.05 10.38L11.02 12.17ZM11.5 10.54L15.38 9.39L15.63 8.91L11.76 10.06Z',
    // the underside of the bottom curl
    {
      d: 'M10.22 4.62L9.92 4.75L9.65 4.94L9.42 5.19L9.23 5.49L9.05 6.02L9 6.4L9.06 7.2L17.68 4.64L17.61 3.84L17.66 3.46L17.77 3.1L18.03 2.64L18.27 2.39L18.53 2.19L18.83 2.07Z',
      opacity: 0.45,
    },
    // the quill
    'M12 14L10.74 11.71L10.06 10.93C9.88 8.44 8.27 5.62 6.51 3.97L6.39 4.93L5.54 3.34C4.13 2.34 2.42 1.84 1.5 2C1.75 3.37 2.44 4.89 3.69 6.44L4.79 6.96L4.47 7.45C5.99 9.19 7.81 10.78 9.22 11.67L9.9 12.45ZM8.98 10.82L2.87 3.45L3.05 3.29L9.24 10.58Z',
  ],
  // A Game Boy cartridge: grip ridges, the embossed logo, the label
  // recess and the arrow below it.
  cartridge: [
    'M4 2h16a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM3 4h1.25v.5H3zM3 5h1.25v.5H3zM3 6h1.25v.5H3zM19.75 4H21v.5h-1.25zM19.75 5H21v.5h-1.25zM19.75 6H21v.5h-1.25zM7 3.2h10a1.6 1.6 0 0 1 0 3.2H7a1.6 1.6 0 0 1 0-3.2zM7 3.8a1 1 0 0 0 0 2h10a1 1 0 0 0 0-2zM9.5 4.55h5v.5h-5zM6 7.75h12a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1zM5.6 8.35v9.3h12.8v-9.3zM10.5 19h3L12 20.75z',
  ],
  camera:
    'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z',
  back: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
} as const satisfies Record<string, string | readonly Layer[]>

/** One layer of a layered icon, optionally drawn lighter for shading. */
type Layer = string | { readonly d: string; readonly opacity: number }

export type IconName = keyof typeof PATHS

/**
 * Sized by the surrounding font size (1em square). An icon given as layers
 * is drawn bottom to top, each layer cutting a gap into those beneath it.
 */
export function Icon({ name }: { name: IconName }) {
  const id = useId().replace(/[^\w-]/g, '')
  const paths: string | readonly Layer[] = PATHS[name]
  if (typeof paths === 'string') {
    return (
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
        <path d={paths} />
      </svg>
    )
  }
  const layers = paths.map((layer) => (typeof layer === 'string' ? { d: layer } : layer))
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      <defs>
        {layers.slice(0, -1).map((_, i) => (
          <mask
            key={i}
            id={`${id}-${String(i)}`}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="24"
            height="24"
          >
            <rect width="24" height="24" fill="#fff" />
            {layers.slice(i + 1).map(({ d }) => (
              <path
                key={d}
                d={d}
                fill="#000"
                stroke="#000"
                strokeWidth={1.6}
                strokeLinejoin="round"
              />
            ))}
          </mask>
        ))}
      </defs>
      {layers.map((layer, i) => (
        <path
          key={layer.d}
          d={layer.d}
          fillRule="evenodd"
          opacity={'opacity' in layer ? layer.opacity : undefined}
          mask={i < layers.length - 1 ? `url(#${id}-${String(i)})` : undefined}
        />
      ))}
    </svg>
  )
}
