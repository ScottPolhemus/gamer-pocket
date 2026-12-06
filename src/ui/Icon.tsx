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
  // A parchment scroll seen a little from above, with a fountain pen
  // writing on it. Its rolls are cylinders, the nearer bottom one larger,
  // each with an oval end showing the rolled-up sheet.
  write: [
    // the sheet, narrowing toward the top
    'M6.2 6C6.7 10 6.5 13.8 5.4 17.5h12C16.8 13.8 16.8 10 16.4 6z',
    // the top roll and its end
    'M5.4 2.75H16.9a1.3 1.625 0 0 1 0 3.25H5.4z',
    'M4.6 2.75a1.15 1.625 0 1 0 0 3.25a1.15 1.625 0 1 0 0-3.25zM4.75 3.75a.45 .62 0 1 0 0 1.25a.45 .62 0 1 0 0-1.25z',
    // the bottom roll and its end
    'M8.2 16.5H19.3V21H8.2a1.6 2.25 0 0 1 0-4.5z',
    'M19.6 16.5a1.45 2.25 0 1 0 0 4.5a1.45 2.25 0 1 0 0-4.5zM19.45 17.95a.55 .8 0 1 0 0 1.6a.55 .8 0 1 0 0-1.6z',
    // a fountain pen: a large nib with sharp shoulders, slit and breather
    // hole, a waisted grip, trim band and a tapering barrel
    'M10 14C11.48 12.6 13.62 12.81 14.88 12.04L15.31 10.55L13.45 8.69L11.96 9.12C11.19 10.38 11.4 12.52 10 14ZM10.26 13.54L12.54 11.26L12.74 11.46L10.46 13.74ZM12.94 11.06m-0.34 0.34a0.48 0.48 0 1 0 0.68 -0.68a0.48 0.48 0 1 0 -0.68 0.68ZM13.86 8.44C14.41 7.97 14.75 7.47 15.07 6.83L17.17 8.93C16.53 9.25 16.03 9.59 15.56 10.14ZM15.35 6.45L15.72 5.98L18.02 8.28L17.55 8.65ZM16.02 5.62C16.88 4.56 18.04 3.56 19.23 2.83C20.57 2.01 21.64 1.64 22 2C22.36 2.36 21.99 3.43 21.17 4.77C20.44 5.96 19.44 7.12 18.38 7.98Z',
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
} as const satisfies Record<string, string | readonly string[]>

export type IconName = keyof typeof PATHS

/**
 * Sized by the surrounding font size (1em square). An icon given as layers
 * is drawn bottom to top, each layer cutting a gap into those beneath it.
 */
export function Icon({ name }: { name: IconName }) {
  const id = useId().replace(/[^\w-]/g, '')
  const paths: string | readonly string[] = PATHS[name]
  if (typeof paths === 'string') {
    return (
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
        <path d={paths} />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      <defs>
        {paths.slice(0, -1).map((_, i) => (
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
            {paths.slice(i + 1).map((d) => (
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
      {paths.map((d, i) => (
        <path
          key={d}
          d={d}
          fillRule="evenodd"
          mask={i < paths.length - 1 ? `url(#${id}-${String(i)})` : undefined}
        />
      ))}
    </svg>
  )
}
