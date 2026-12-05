import { CORES, type CoreId } from '../../emulator/types.ts'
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
  const { color, screenFilter, core, rumble } = useSettings()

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
      <select
        className={styles.select}
        aria-label="Core"
        title="Emulator core for new games (saved games resume on the core that saved them). The printer, tilt and camera need SameBoy; rumble needs SameBoy or mGBA."
        value={core}
        onChange={(event) => {
          settingsStore.update({ core: event.target.value as CoreId })
        }}
      >
        {CORES.map(({ id, label }) => (
          <option key={id} value={id}>
            {label} core
          </option>
        ))}
      </select>
      <select
        className={styles.select}
        aria-label="Rumble"
        title="Games with a rumble cartridge shake your gamepad, or your phone."
        value={rumble ? 'on' : 'off'}
        onChange={(event) => {
          settingsStore.update({ rumble: event.target.value === 'on' })
        }}
      >
        <option value="on">Rumble on</option>
        <option value="off">Rumble off</option>
      </select>
    </div>
  )
}
