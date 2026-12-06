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
  // A parchment scroll, seen slightly from above, with a quill laid on it.
  quill: [
    // the sheet, with lines of writing
    'M6 4.2C5.1 8.2 5.6 12.4 4.2 18.6L17.9 18C18.1 12.8 16.3 8.8 15.8 3.8ZM7.3 8.2Q10 7.7 12.8 7.7v.8Q10 8.5 7.2 9zM7 11.2Q10 10.7 12.6 10.7v.8Q10 11.5 6.9 12zM6.7 14.2Q8.5 13.8 10 13.8v.8Q8.5 14.6 6.6 15z',
    // its top roll
    'M5.9 2.6C9 2.4 12.5 2.1 15.9 1.9a1.35 1.35 0 0 1 .15 2.7C12.5 4.8 9 5 5.9 5.3a1.35 1.35 0 0 1 0-2.7zM5.9 3.4a.55.55 0 1 0 0 1.1a.55.55 0 1 0 0-1.1z',
    // its bottom roll
    'M3.6 17.5C8.5 17.6 13.5 17.2 18.6 16.9a1.6 1.6 0 0 1 .1 3.2C13.6 20.4 8.6 20.8 3.6 20.7a1.6 1.6 0 0 1 0-3.2zM18.6 17.9a.65.65 0 1 0 .01 1.3a.65.65 0 1 0-.01-1.3z',
    // the quill
    'M9 16L11.53 14.24L12.36 13.34C15.27 12.83 18.39 10.59 20.1 8.32L18.97 8.3L20.72 7.1C21.72 5.33 22.11 3.25 21.8 2.2C20.22 2.66 18.53 3.65 16.86 5.32L16.37 6.67L15.76 6.36C13.91 8.36 12.26 10.68 11.4 12.45L10.56 13.34ZM12.37 12.06L20.27 3.99L20.48 4.18L12.67 12.35Z',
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
            id={`${id}-${i}`}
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
                strokeWidth={2}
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
          mask={i < paths.length - 1 ? `url(#${id}-${i})` : undefined}
        />
      ))}
    </svg>
  )
}
