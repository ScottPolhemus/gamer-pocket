import { useRef } from 'react'

import styles from './Menu.module.css'

export function FileButton({
  label,
  accept,
  className = styles.secondary,
  onFile,
}: {
  label: string
  accept: string
  className?: string
  onFile: (file: File) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <>
      <button type="button" className={className} onClick={() => inputRef.current?.click()}>
        {label}
      </button>
      <input
        ref={inputRef}
        className={styles.hiddenInput}
        type="file"
        accept={accept}
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = '' // Allow picking the same file again.
          if (file) onFile(file)
        }}
      />
    </>
  )
}
