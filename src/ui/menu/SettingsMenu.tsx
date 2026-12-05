import {
  SCREEN_FILTERS,
  settingsStore,
  THEME_COLORS,
  useSettings,
  type ScreenFilter,
  type ThemeColor,
} from '../../settings/settings.ts'
import styles from './Menu.module.css'

export function SettingsMenu() {
  const { color, screenFilter } = useSettings()

  return (
    <div className={styles.group}>
      <select
        className={styles.select}
        aria-label="Color"
        value={color}
        onChange={(event) => {
          settingsStore.update({ color: event.target.value as ThemeColor })
        }}
      >
        {THEME_COLORS.map(({ label, value }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <select
        className={styles.select}
        aria-label="Screen filter"
        value={screenFilter}
        onChange={(event) => {
          settingsStore.update({ screenFilter: event.target.value as ScreenFilter })
        }}
      >
        {SCREEN_FILTERS.map(({ label, value }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  )
}
