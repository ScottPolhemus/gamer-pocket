import { useSyncExternalStore } from 'react'

import { CORE } from '../../config.ts'
import { supportsRumble } from '../../emulator/types.ts'
import { canVibrateDevice, hasGamepad, subscribeGamepads } from '../../input/rumbleSupport.ts'
import { settingsStore, THEME_COLORS, useSettings } from '../../settings/settings.ts'
import styles from './Menu.module.css'
import { MenuView, MuteButton, Toggle } from './MenuView.tsx'

/** Rumble can be felt: the core drives the motor, and something can shake. */
function useRumbleAvailable(): boolean {
  const gamepad = useSyncExternalStore(subscribeGamepads, hasGamepad)
  return supportsRumble(CORE) && (gamepad || canVibrateDevice())
}

export function SettingsMenu({ onBack }: { onBack: () => void }) {
  const { color, screenFilter, rumble } = useSettings()
  const rumbleAvailable = useRumbleAvailable()
  const colorLabel = THEME_COLORS.find(({ value }) => value === color)?.label

  return (
    <MenuView title="Settings" onBack={onBack} actions={<MuteButton />}>
      <div className={styles.field}>
        <p className={styles.fieldLabel} id="settings-color">
          Color <span className={styles.fieldValue}>· {colorLabel}</span>
        </p>
        <div role="radiogroup" aria-labelledby="settings-color" className={styles.swatches}>
          {THEME_COLORS.map(({ label, value }) => (
            <label key={value} className={styles.swatch}>
              <input
                type="radio"
                className={styles.overlayInput}
                name="color"
                aria-label={label}
                checked={value === color}
                onChange={() => {
                  settingsStore.update({ color: value })
                }}
              />
              <span style={{ backgroundColor: value }} />
            </label>
          ))}
        </div>
      </div>
      <Toggle
        label="LCD grid"
        checked={screenFilter === 'lcd'}
        onChange={(on) => {
          settingsStore.update({ screenFilter: on ? 'lcd' : 'none' })
        }}
      />
      {rumbleAvailable && (
        <Toggle
          label="Rumble"
          checked={rumble}
          onChange={(on) => {
            settingsStore.update({ rumble: on })
          }}
          hint="Games with a rumble cartridge shake your gamepad, or your phone."
        />
      )}
    </MenuView>
  )
}
