import { CORE } from '../../config.ts'
import { supportsFrameBlending } from '../../emulator/types.ts'
import { settingsStore, THEME_COLORS, useSettings } from '../../settings/settings.ts'
import styles from './Menu.module.css'
import { MenuView, MuteButton, Toggle } from './MenuView.tsx'

export function SettingsMenu({ onBack }: { onBack: () => void }) {
  const { color, screenFilter, frameBlending, rumble } = useSettings()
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
      {supportsFrameBlending(CORE) && (
        <Toggle
          label="Frame blending"
          checked={frameBlending}
          onChange={(on) => {
            settingsStore.update({ frameBlending: on })
          }}
          hint="Blends each frame with the one before, like a Game Boy's LCD, which smooths flickering sprites."
        />
      )}
      <Toggle
        label="Rumble"
        checked={rumble}
        onChange={(on) => {
          settingsStore.update({ rumble: on })
        }}
        hint="Games with a rumble cartridge shake your gamepad, or your phone."
      />
    </MenuView>
  )
}
