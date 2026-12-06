import { CORES, type CoreId } from '../../emulator/types.ts'
import { settingsStore, THEME_COLORS, useSettings } from '../../settings/settings.ts'
import styles from './Menu.module.css'
import { Choice, MenuView } from './MenuView.tsx'

const ON_OFF = [
  { label: 'Off', value: 'off' },
  { label: 'On', value: 'on' },
] as const

const onOff = (on: boolean) => (on ? 'on' : 'off')

export function SettingsMenu({ onBack }: { onBack: () => void }) {
  const { color, screenFilter, frameBlending, core, rumble } = useSettings()
  const colorLabel = THEME_COLORS.find(({ value }) => value === color)?.label

  return (
    <MenuView title="Settings" onBack={onBack}>
      <div className={styles.field}>
        <p className={styles.fieldLabel} id="settings-color">
          Color <span className={styles.fieldValue}>· {colorLabel}</span>
        </p>
        <div role="radiogroup" aria-labelledby="settings-color" className={styles.swatches}>
          {THEME_COLORS.map(({ label, value }) => (
            <label key={value} className={styles.swatch}>
              <input
                type="radio"
                className={styles.radio}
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
      <Choice
        label="LCD grid"
        options={ON_OFF}
        value={onOff(screenFilter === 'lcd')}
        onChange={(value) => {
          settingsStore.update({ screenFilter: value === 'on' ? 'lcd' : 'none' })
        }}
      />
      <Choice
        label="Frame blending"
        options={ON_OFF}
        value={onOff(frameBlending)}
        onChange={(value) => {
          settingsStore.update({ frameBlending: value === 'on' })
        }}
        hint="Blends each frame with the one before, like a Game Boy's LCD, which smooths flickering sprites. SameBoy core only."
      />
      <Choice
        label="Rumble"
        options={ON_OFF}
        value={onOff(rumble)}
        onChange={(value) => {
          settingsStore.update({ rumble: value === 'on' })
        }}
        hint="Games with a rumble cartridge shake your gamepad, or your phone."
      />
      <Choice<CoreId>
        label="Core"
        options={CORES.map(({ id, label }) => ({ label, value: id }))}
        value={core}
        onChange={(value) => {
          settingsStore.update({ core: value })
        }}
        hint="The emulator for new games; saved games resume on the core that saved them. The printer, tilt and camera need SameBoy; rumble needs SameBoy or mGBA."
      />
    </MenuView>
  )
}
