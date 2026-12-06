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
  // and forward at the bottom, with a fountain pen writing on it. Projected from a 3D
  // model; the undersides of the curls are drawn lighter.
  write: [
    // the underside of the top curl, curling back
    {
      d: 'M13.5 6.46L12.97 6.37L12.6 6.41L12.23 6.52L11.88 6.71L11.56 6.96L11.27 7.27L11.02 7.64L10.74 8.25L10.63 8.69L10.59 9.13L10.64 9.78L10.75 10.18L10.92 10.55L1.34 7.7L1.1 7.14L1 6.5L1.05 5.84L1.23 5.19L1.55 4.6L1.97 4.11L2.47 3.76L2.83 3.61L3.2 3.53L3.56 3.54L3.91 3.61Z',
      opacity: 0.45,
    },
    // the face of the sheet
    'M16.87 22.44L16.39 22.2L16.13 21.94L15.93 21.6L15.77 20.99L15.52 19.05L15.37 17.29L15.26 13.08L15.1 10.66L14.77 8.06L14.66 7.65L14.38 7.13L13.98 6.72L13.5 6.46L3.91 3.61L4.39 3.87L4.79 4.28L5.07 4.81L5.18 5.21L5.42 6.94L5.6 8.91L5.68 10.45L5.76 14.01L5.93 16.2L6.22 18.36L6.34 18.75L6.54 19.09L6.8 19.35L7.28 19.59Z',
    // the underside of the bottom curl, curling forward
    {
      d: 'M18.73 19.26L18.9 19.63L19 20.25L18.97 20.69L18.77 21.32L18.55 21.7L18.11 22.15L17.77 22.35L17.23 22.47L16.87 22.44L7.28 19.59L7.64 19.63L8.18 19.5L8.68 19.17L9.08 18.67L9.27 18.27L9.41 17.62L9.36 16.98L9.14 16.42Z',
      opacity: 0.45,
    },
    // a fountain pen: a large nib with sharp shoulders, slit and breather
    // hole, a waisted grip, trim band and a tapering barrel
    'M11.5 13C12.85 11.71 14.52 11.63 15.63 10.86L16.15 9.62L14.88 8.35L13.64 8.88C12.88 9.98 12.79 11.65 11.5 13ZM11.76 12.6L13.85 10.51L13.99 10.65L11.9 12.74ZM14.2 10.3m-0.23 0.23a0.33 0.33 0 1 0 0.46 -0.46a0.33 0.33 0 1 0 -0.46 0.46ZM15.24 8.11C15.73 7.67 16.06 7.23 16.39 6.68L17.82 8.11C17.27 8.44 16.84 8.77 16.39 9.26ZM16.66 6.34L17.02 5.92L18.58 7.48L18.16 7.84ZM17.3 5.6C18.11 4.65 19.16 3.72 20.19 2.99C21.36 2.18 22.25 1.75 22.5 2C22.75 2.25 22.32 3.14 21.51 4.31C20.78 5.34 19.85 6.39 18.9 7.2Z',
  ],
  // A Game Boy cartridge: grip ridges, the embossed logo, the label
  // recess and the arrow below it.
  cartridge: [
    'M4 2h16a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM3 4h1.25v.5H3zM3 5h1.25v.5H3zM3 6h1.25v.5H3zM19.75 4H21v.5h-1.25zM19.75 5H21v.5h-1.25zM19.75 6H21v.5h-1.25zM7 3.2h10a1.6 1.6 0 0 1 0 3.2H7a1.6 1.6 0 0 1 0-3.2zM7 3.8a1 1 0 0 0 0 2h10a1 1 0 0 0 0-2zM9.5 4.55h5v.5h-5zM6 7.75h12a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1zM5.6 8.35v9.3h12.8v-9.3zM10.5 19h3L12 20.75z',
  ],
  camera:
    'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z',
  tilt: 'M16.48 2.52c3.27 1.55 5.61 4.72 5.97 8.48h1.5C23.44 4.84 18.29 0 12 0l-.66.03 3.81 3.81 1.33-1.32zm-6.25-.77c-.59-.59-1.54-.59-2.12 0L1.75 8.11c-.59.59-.59 1.54 0 2.12l12.02 12.02c.59.59 1.54.59 2.12 0l6.36-6.36c.59-.59.59-1.54 0-2.12L10.23 1.75zm4.6 19.44L2.81 9.17l6.36-6.36 12.02 12.02-6.36 6.36zm-7.31.29C4.25 19.94 1.91 16.76 1.55 13H.05C.56 19.16 5.71 24 12 24l.66-.03-3.81-3.81-1.33 1.32z',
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
