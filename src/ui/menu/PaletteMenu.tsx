import { cssColor, PALETTES, type PaletteOption } from '../../settings/palettes.ts'
import { settingsStore, useSettings } from '../../settings/settings.ts'
import styles from './Menu.module.css'
import { MenuView, MuteButton } from './MenuView.tsx'

const GROUPS = [
  { group: 'classic', label: 'Game Boy' },
  { group: 'color', label: 'Game Boy Color' },
] as const

/**
 * A palette's look: its background shades, lightest at the top, with a dot
 * for each sprite palette that has colours of its own.
 */
function PalettePreview({ colors }: { colors: PaletteOption['colors'] }) {
  const background = colors.slice(0, 4)
  const sprites = [colors.slice(4, 8), colors.slice(8, 12)].filter((shades) =>
    shades.some((color, i) => color !== background[i]),
  )
  return (
    <span className={styles.palettePreview} aria-hidden="true">
      {background.map((color, i) => (
        <span key={i} style={{ backgroundColor: cssColor(color) }} />
      ))}
      {sprites.length > 0 && (
        <span className={styles.paletteSprites}>
          {sprites.map((shades, i) => (
            <span
              key={i}
              style={{
                backgroundColor: cssColor(shades[1] ?? 0),
                borderColor: cssColor(shades[2] ?? 0),
              }}
            />
          ))}
        </span>
      )}
    </span>
  )
}

/** Chooses the colours original Game Boy games are shown in. */
export function PaletteMenu({ onBack }: { onBack: () => void }) {
  const { palette } = useSettings()

  return (
    <MenuView title="Palette" onBack={onBack} actions={<MuteButton />}>
      {GROUPS.map(({ group, label }) => (
        <div key={group} className={styles.field}>
          <p className={styles.fieldLabel} id={`palette-${group}`}>
            {label}
          </p>
          <div role="radiogroup" aria-labelledby={`palette-${group}`} className={styles.palettes}>
            {PALETTES.filter((option) => option.group === group).map((option) => (
              <label key={option.value} className={styles.palette}>
                <input
                  type="radio"
                  className={styles.overlayInput}
                  name="palette"
                  value={option.value}
                  aria-label={option.label}
                  checked={option.value === palette}
                  onChange={() => {
                    settingsStore.update({ palette: option.value })
                  }}
                />
                <span className={styles.paletteKey}>
                  <PalettePreview colors={option.colors} />
                  <span className={styles.paletteLabel}>{option.label}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
      <p className={styles.hint}>Game Boy Color games show their own colors.</p>
    </MenuView>
  )
}
