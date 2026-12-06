import { useId, type ReactNode } from 'react'

import { settingsStore, useSettings } from '../../settings/settings.ts'
import { Icon, type IconName } from '../Icon.tsx'
import { usePlayerServices, usePlayerState } from '../PlayerContext.ts'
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
        {onBack && <IconButton icon="back" label="Back" onClick={onBack} />}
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
  onClick,
}: {
  icon: IconName
  label: string
  pressed?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={styles.iconButton}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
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
  onClick,
}: {
  icon: IconName
  label: string
  /** Shown after the label, e.g. the current choice. */
  value?: string
  onClick: () => void
}) {
  return (
    <button type="button" className={styles.tile} onClick={onClick}>
      <Icon name={icon} />
      <span>
        {label}
        {value && <span className={styles.tileValue}> {value}</span>}
      </span>
    </button>
  )
}

/** A labelled row of mutually exclusive options (native radio buttons). */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  hint,
}: {
  label: string
  options: readonly { label: string; value: T }[]
  value: T
  onChange: (value: T) => void
  hint?: string
}) {
  const id = useId()
  return (
    <div className={styles.field}>
      <div className={styles.fieldRow}>
        <span id={id} className={styles.fieldLabel}>
          {label}
        </span>
        <div role="radiogroup" aria-labelledby={id} className={styles.segmented}>
          {options.map((option) => (
            <label key={option.value} className={styles.segment}>
              <input
                type="radio"
                className={styles.radio}
                name={id}
                checked={option.value === value}
                onChange={() => {
                  onChange(option.value)
                }}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
      </div>
      {hint && <p className={styles.hint}>{hint}</p>}
    </div>
  )
}
