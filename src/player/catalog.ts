/**
 * Built-in games, listed alongside the user's library and downloaded on
 * first play. Only include ROMs you have the right to distribute (public
 * domain or openly licensed homebrew).
 */
export interface CatalogEntry {
  /** SHA-256 of the ROM (hex). Downloads are verified against it. */
  id: string
  title: string
  /** Absolute URL, or a path relative to the app's base URL. */
  url: string
  license: string
}

export const BUILT_IN_GAMES: readonly CatalogEntry[] = []
