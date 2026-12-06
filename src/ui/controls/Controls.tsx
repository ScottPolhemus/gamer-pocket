import { useSyncExternalStore, type CSSProperties } from 'react'

import { CONTROL_GROUPS, type ControlGroup, type ControlShape } from '../../input/controlLayout.ts'
import { usePlayerServices } from '../PlayerContext.ts'
import styles from './Controls.module.css'

const POSITION_CLASS = {
  dpad: styles.left,
  actions: styles.right,
  options: styles.bottom,
} as const

function shapeStyle(shape: ControlShape, group: ControlGroup): CSSProperties {
  const pct = (value: number, total: number) => `${(100 * value) / total}%`
  if (shape.type === 'circle') {
    return {
      left: pct(shape.x - shape.r, group.width),
      top: pct(shape.y - shape.r, group.height),
      width: pct(shape.r * 2, group.width),
      height: pct(shape.r * 2, group.height),
    }
  }
  return {
    left: pct(shape.x, group.width),
    top: pct(shape.y, group.height),
    width: pct(shape.w, group.width),
    height: pct(shape.h, group.height),
    borderRadius: shape.h / 2,
  }
}

/** The D-pad, A/B and Start/Select. Input is handled by GameInput. */
export function Controls() {
  const { input } = usePlayerServices()
  const pressed = useSyncExternalStore(input.subscribe, input.getPressed)

  return CONTROL_GROUPS.map((group) => (
    <div
      key={group.id}
      className={`${styles.container} ${POSITION_CLASS[group.id]}`}
      // A mouse press on the controls keeps focus where it is (in a menu).
      onMouseDown={(event) => {
        event.preventDefault()
      }}
    >
      <div
        className={styles.inner}
        style={{ '--w': group.width, '--h': group.height } as CSSProperties}
        ref={(element) => {
          input.setGroupElement(group.id, element)
          return () => {
            input.setGroupElement(group.id, null)
          }
        }}
      >
        {group.controls.map(({ button, shape }) => (
          <span
            key={button}
            data-button={button}
            data-pressed={pressed.has(button) || undefined}
            className={[
              styles.outline,
              shape.type === 'circle' ? styles.circle : '',
              pressed.has(button) ? styles.pressed : '',
            ].join(' ')}
            style={shapeStyle(shape, group)}
          />
        ))}
      </div>
    </div>
  ))
}
