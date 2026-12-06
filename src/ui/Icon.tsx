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
  // and forward at the bottom, with a fountain pen writing on it. Projected
  // from a 3D model, turned toward the pen to show its depth.
  write: [
    // the back of the top curl
    'M15.8 4.09L15.58 4.19L15.38 4.41L15.19 4.87L15.1 5.32L15.09 6.38L15.24 7.31L2.67 9.2L2.52 8.27L2.53 7.21L2.62 6.77L2.76 6.4L2.87 6.22L3.15 6Z',
    // the face of the sheet, drawn as an outline
    {
      outline:
        'M18.88 20.02L18.72 20L18.56 19.9L18.39 19.75L18.24 19.53L17.97 18.96L17.79 18.26L17.57 15.27L17.47 10.13L17.29 6.96L17.16 6.03L17.01 5.5L16.68 4.75L16.37 4.33L16.04 4.11L15.8 4.09L3.23 5.98L3.47 6.01L3.72 6.15L4.04 6.53L4.44 7.4L4.66 8.29L4.88 11.47L4.96 16.06L5.15 19.6L5.22 20.15L5.4 20.85L5.67 21.43L5.9 21.73L6.15 21.89L6.31 21.92Z',
    },
    // the underside of the bottom curl
    'M19.36 17.43L19.5 18.52L19.45 19.19L19.38 19.47L19.23 19.79L18.96 20.01L6.31 21.92L6.53 21.83L6.66 21.69L6.88 21.08L6.93 20.42L6.79 19.32Z',
    // a fountain pen: a large nib with sharp shoulders, slit and breather
    // hole, then a grip, trim band and tapering barrel whose joins curve
    // round the pen and whose highlights make it look round
    'M10.5 14C11.92 12.6 14.06 12.81 15.29 12.03L15.66 10.55Q14.41 9.92 13.73 8.69L12.27 9.13C11.54 10.39 11.84 12.52 10.5 14ZM10.74 13.54L12.93 11.26L13.13 11.46L10.95 13.74ZM13.32 11.06m-0.34 0.35a0.49 0.49 0 1 0 0.68 -0.71a0.49 0.49 0 1 0 -0.68 0.71ZM14.13 8.44Q14.73 9.59 15.9 10.14C16.34 9.59 16.83 9.25 17.46 8.93Q16.08 8.18 15.27 6.83C14.98 7.47 14.66 7.98 14.13 8.44ZM14.69 8.58C15.03 8.1 15.28 7.76 15.43 7.51L15.67 7.73C15.44 8.03 15.18 8.36 14.88 8.76ZM15.54 6.46Q16.39 7.85 17.82 8.64L18.28 8.27Q16.8 7.43 15.89 5.99ZM16.17 5.62Q17.11 7.1 18.63 7.98C19.65 7.11 20.6 5.95 21.28 4.77C22.05 3.43 22.38 2.36 22 2C21.62 1.64 20.57 2.01 19.27 2.83C18.11 3.57 16.99 4.57 16.17 5.62ZM17.06 5.56C17.93 4.43 19.11 3.37 20.6 2.62C19.33 3.58 18.2 4.69 17.31 5.79Z',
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

/** One layer of a layered icon: a filled shape, or one drawn as an outline. */
type Layer = string | { readonly outline: string }

export type IconName = keyof typeof PATHS

/**
 * Sized by the surrounding font size (1em square). An icon given as layers
 * is drawn bottom to top, each layer cutting a gap into those beneath it.
 * An outlined layer is stroked just inside its edge, so the layers above it
 * cover the stroke as they would the filled shape.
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
  const layers = paths.map((layer) =>
    typeof layer === 'string' ? { d: layer, outline: false } : { d: layer.outline, outline: true },
  )
  const maskOf = (i: number) => (i < layers.length - 1 ? `url(#${id}-${String(i)})` : undefined)
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      <defs>
        {layers.map(({ d, outline }, i) => [
          i < layers.length - 1 && (
            <mask
              key={`m${String(i)}`}
              id={`${id}-${String(i)}`}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width="24"
              height="24"
            >
              <rect width="24" height="24" fill="#fff" />
              {layers.slice(i + 1).map((above) => (
                <path
                  key={above.d}
                  d={above.d}
                  fill="#000"
                  stroke="#000"
                  strokeWidth={1.6}
                  strokeLinejoin="round"
                />
              ))}
            </mask>
          ),
          outline && (
            <clipPath key={`c${String(i)}`} id={`${id}-c${String(i)}`}>
              <path d={d} />
            </clipPath>
          ),
        ])}
      </defs>
      {layers.map(({ d, outline }, i) =>
        outline ? (
          <g key={d} mask={maskOf(i)}>
            <path
              d={d}
              fill="none"
              stroke="currentColor"
              strokeWidth={3.2}
              strokeLinejoin="round"
              clipPath={`url(#${id}-c${String(i)})`}
            />
          </g>
        ) : (
          <path key={d} d={d} fillRule="evenodd" mask={maskOf(i)} />
        ),
      )}
    </svg>
  )
}
