import { useLayoutEffect, useRef, type ReactNode } from 'react'

import { useSettings } from '../../settings/settings.ts'
import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import styles from './Screen.module.css'

export function Screen({ children }: { children: ReactNode }) {
  const { controller, screen } = usePlayerServices()
  const { status, notice } = usePlayerState()
  const { screenFilter } = useSettings()
  const slotRef = useRef<HTMLDivElement>(null)

  // The canvas is owned by the emulator (its rendering lives in a worker), so
  // it is attached rather than rendered by React.
  useLayoutEffect(() => {
    const slot = slotRef.current
    if (!slot) return
    slot.append(screen)
    return () => {
      screen.remove()
    }
  }, [screen])

  const running = status === 'running'
  const paused = status === 'paused'

  // A tap pauses; the pause menu's Resume button resumes.
  const onClick = () => {
    if (running) void controller.pause()
  }

  const borderClass = [
    styles.border,
    running || paused ? styles.active : '',
    running ? styles.running : '',
    paused ? styles.paused : '',
  ].join(' ')

  return (
    <div className={styles.container}>
      <div
        className={borderClass}
        onClick={onClick}
        data-testid="screen"
        // Menus are shown here (and scroll), and a tap pauses.
        data-native-touch
        data-status={status}
        aria-label={running ? 'Game screen. Tap to pause.' : undefined}
      >
        {!running && <div className={styles.content}>{children}</div>}
        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
        <span className={`${styles.overlay} ${screenFilter === 'lcd' ? styles.lcd : ''}`} />
        <div className={styles.canvasSlot} ref={slotRef} />
      </div>
      <h1 className={styles.title}>Gamer Pocket</h1>
    </div>
  )
}
