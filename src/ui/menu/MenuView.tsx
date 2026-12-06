import { useId, useRef, type ReactNode } from 'react'

import { settingsStore, useSettings } from '../../settings/settings.ts'
import { Icon, type IconName } from '../Icon.tsx'
import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
import type { MenuTarget } from './AppMenu.tsx'
import styles from './Menu.module.css'

/**
 * One full-screen view of the menu: a header, a body that scrolls within
 * the screen when it doesn't fit, and an optional footer that stays put.
 */
export function MenuView({
  title,
  subtitle,
  onBack,
  actions,
  footer,
  children,
}: {
  title: string
  subtitle?: string
  onBack?: () => void
  actions?: ReactNode
  footer?: ReactNode
  children?: ReactNode
}) {
  const { controller } = usePlayerServices()
  const { error } = usePlayerState()

  return (
    <section className={styles.view} aria-label={title}>
      <header className={onBack ? styles.headerWithBack : styles.header}>
        {onBack && <IconButton icon="back" label="Back" back onClick={onBack} />}
        <div className={styles.titles}>
          <h2 className={styles.heading}>{title}</h2>
          {subtitle && <p className={styles.subheading}>{subtitle}</p>}
        </div>
        {actions}
      </header>
      <div className={styles.body} data-menu-body>
        {error && (
          <p
            className={styles.error}
            role="alert"
            title="Dismiss"
            onClick={() => {
              controller.dismissError()
            }}
          >
            {error}
          </p>
        )}
        {children}
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </section>
  )
}

export function IconButton({
  icon,
  label,
  pressed,
  opens,
  back,
  onClick,
}: {
  icon: IconName
  label: string
  pressed?: boolean
  /** The menu it opens; going back there focuses it again (see MenuTarget). */
  opens?: MenuTarget
  /** The view's Back button, which B (and Escape) go to. */
  back?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={styles.iconButton}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      data-opens={opens}
      data-nav-back={back ? true : undefined}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  )
}

export function MuteButton() {
  const { muted } = useSettings()
  return (
    <IconButton
      icon={muted ? 'volumeOff' : 'volumeUp'}
      label="Mute"
      pressed={muted}
      onClick={() => {
        settingsStore.update({ muted: !muted })
      }}
    />
  )
}

/** A large square button in a grid of actions. */
export function Tile({
  icon,
  label,
  value,
  opens,
  onClick,
}: {
  icon: IconName
  label: string
  /** Shown after the label, e.g. the current choice. */
  value?: string
  /** The menu it opens; going back there focuses it again (see MenuTarget). */
  opens?: MenuTarget
  onClick: () => void
}) {
  return (
    <button type="button" className={styles.tile} data-opens={opens} onClick={onClick}>
      <Icon name={icon} />
      <span>
        {label}
        {value && <span className={styles.tileValue}> {value}</span>}
      </span>
    </button>
  )
}

/** How far a swipe across a toggle must go to switch it, in CSS pixels. */
const SWIPE_DISTANCE = 10

/**
 * An Off/On switch: a checkbox, so a click or tap anywhere on it (or its
 * label), Space or the joypad's A turns it over. Swiping across it also
 * works: right for on, left for off.
 */
export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  hint?: string
}) {
  const id = useId()
  /** The pointer pressed on the switch, while it may still swipe. */
  const swipe = useRef<{ pointerId: number; x: number; y: number; swiped: boolean } | null>(null)
  /** Set after a swipe, so the click that ends it (with a mouse) doesn't toggle. */
  const ignoreClick = useRef(false)

  return (
    <div className={styles.field}>
      <div className={styles.fieldRow}>
        <label htmlFor={id} className={styles.fieldLabel}>
          {label}
        </label>
        <span
          className={styles.toggle}
          onPointerDown={(event) => {
            swipe.current = {
              pointerId: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              swiped: false,
            }
          }}
          onPointerMove={(event) => {
            const start = swipe.current
            if (start?.pointerId !== event.pointerId || start.swiped) return
            const dx = event.clientX - start.x
            const dy = event.clientY - start.y
            if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy)) return
            start.swiped = true
            if (dx > 0 !== checked) onChange(dx > 0)
          }}
          onPointerUp={(event) => {
            if (swipe.current?.pointerId !== event.pointerId) return
            if (swipe.current.swiped) {
              // A click follows in this same task, if at all.
              ignoreClick.current = true
              setTimeout(() => {
                ignoreClick.current = false
              }, 0)
            }
            swipe.current = null
          }}
          onPointerCancel={() => {
            swipe.current = null
          }}
        >
          <input
            id={id}
            type="checkbox"
            role="switch"
            className={styles.overlayInput}
            checked={checked}
            aria-describedby={hint ? `${id}-hint` : undefined}
            onClick={(event) => {
              if (ignoreClick.current) event.preventDefault()
            }}
            onChange={(event) => {
              if (!ignoreClick.current) onChange(event.target.checked)
            }}
          />
          <span className={styles.toggleTrack} aria-hidden="true">
            <span>Off</span>
            <span>On</span>
          </span>
        </span>
      </div>
      {hint && (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      )}
    </div>
  )
}
