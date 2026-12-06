import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'

import type { ButtonName } from '../../emulator/types.ts'
import { nextInDirection, type Direction } from '../../input/spatialNav.ts'
import { usePlayerServices } from '../PlayerContext.ts'

const FOCUSABLE =
  'button:not(:disabled), input:is([type="radio"], [type="checkbox"]):not(:disabled), a[href]'
const DIRECTIONS: Readonly<Partial<Record<ButtonName, Direction>>> = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
}
const ARROW_KEYS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}
/** Holding a direction repeats it after this long, then at this interval. */
const REPEAT_DELAY_MS = 400
const REPEAT_INTERVAL_MS = 120

function focusables(menu: HTMLElement): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.getClientRects().length > 0,
  )
}

const isRadio = (element: Element): element is HTMLInputElement =>
  element instanceof HTMLInputElement && element.type === 'radio'

/**
 * A view's home control: its marked default (the pause menu's Resume),
 * else the selected game, else the first control in its body (for a
 * choice, the chosen option), else its first control (Back).
 */
function homeFocus(menu: HTMLElement): HTMLElement | null {
  const all = focusables(menu)
  return (
    all.find((element) => element.matches('[data-nav-default]')) ??
    all.find((element) => element.matches('[aria-current="true"]')) ??
    all.find(
      (element) => element.closest('[data-menu-body]') && (!isRadio(element) || element.checked),
    ) ??
    all[0] ??
    null
  )
}

/**
 * Where focus starts in a view: after going back, the button that opened
 * the menu just left (see MenuTarget); otherwise its home control.
 */
function defaultFocus(menu: HTMLElement): HTMLElement | null {
  const returnFrom = menu.dataset.returnFrom
  const opener = returnFrom
    ? focusables(menu).find((element) => element.dataset.opens === returnFrom)
    : undefined
  return opener ?? homeFocus(menu)
}

/**
 * B (or Escape) from `from`: to the view's Back button, then through it;
 * in a view without one, to its home control (which it doesn't press).
 */
function goBack(menu: HTMLElement, from: HTMLElement | null): void {
  const back = focusables(menu).find((element) => element.matches('[data-nav-back]'))
  if (back && back === from) {
    back.click()
    return
  }
  const target = back ?? homeFocus(menu)
  if (target && target !== from) focus(target)
}

function focus(element: HTMLElement): void {
  element.focus()
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/** Moves focus from `from` to the nearest control in `direction`; false if there's none. */
function move(menu: HTMLElement, from: HTMLElement, direction: Direction): boolean {
  const candidates = focusables(menu)
    .filter((element) => element !== from)
    .map((element) => ({ box: element.getBoundingClientRect(), item: element }))
  const next = nextInDirection(from.getBoundingClientRect(), candidates, direction)
  if (next) focus(next)
  return !!next
}

/**
 * Menu navigation with the joypad (the on-screen controls, gamepads) and
 * the keyboard.
 *
 * Joypad: the first press of any button shows a focus ring; the D-pad then
 * moves it to the nearest control in that direction, and A clicks it on
 * release (so A isn't still held when a game resumes). B, on release, goes
 * back: to the view's Back button, then through it, or where there's none
 * (the pause menu), to the home control (Resume) without pressing it.
 * Start and Select do nothing else.
 *
 * Keyboard: keys aren't mapped to the joypad while a menu shows, so Tab,
 * Shift+Tab, Enter and Space work as usual (Enter also turns a switch
 * over), and arrow keys within a choice change it. Elsewhere arrow keys
 * move focus like the D-pad, and Escape goes back like B.
 *
 * Returns whether joypad navigation is showing its focus ring, and handlers
 * for the menu element.
 */
export function useMenuNavigation(menuRef: RefObject<HTMLElement | null>) {
  const { input } = usePlayerServices()
  const [active, setActive] = useState(false)
  const activeRef = useRef(false)
  const lastFocused = useRef<HTMLElement | null>(null)

  const hideRing = () => {
    if (!activeRef.current) return
    activeRef.current = false
    setActive(false)
  }

  useEffect(() => {
    input.setKeyboardEnabled(false)
    return () => {
      input.setKeyboardEnabled(true)
    }
  }, [input])

  useEffect(() => {
    const menu = menuRef.current
    if (!menu) return

    /** The control navigation starts from: the focused one, or the last one. */
    const current = (): HTMLElement | null => {
      const focused = document.activeElement
      if (focused instanceof HTMLElement && menu.contains(focused)) return focused
      const last = lastFocused.current
      return last?.isConnected && menu.contains(last) ? last : null
    }

    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement) lastFocused.current = event.target
    }

    // When the view changes under the focus (its control is gone), focus
    // the new view's default, so the joypad and keyboard carry on there.
    const observer = new MutationObserver(() => {
      if (current() || (!activeRef.current && !lastFocused.current)) return
      const target = defaultFocus(menu)
      if (target) focus(target)
    })
    observer.observe(menu, { childList: true, subtree: true })

    // Buttons already held when the menu appears are ignored until released.
    let held: ReadonlySet<ButtonName> = new Set(input.getPressed())
    /** Buttons pressed while navigating; A clicks when released. */
    const armed = new Set<ButtonName>()
    let repeat: ReturnType<typeof setTimeout> | undefined

    const step = (direction: Direction) => {
      const from = current()
      if (from) move(menu, from, direction)
    }

    const onInput = () => {
      const pressed = input.getPressed()
      const down = [...pressed].filter((button) => !held.has(button))
      const up = [...held].filter((button) => !pressed.has(button))
      held = new Set(pressed)

      for (const button of down) {
        const from = current()
        if (!activeRef.current || !from) {
          // The first press only shows where focus is.
          activeRef.current = true
          setActive(true)
          const target = from ?? defaultFocus(menu)
          if (target) focus(target)
          continue
        }
        armed.add(button)
        // e.g. after a mouse click elsewhere took focus away.
        if (document.activeElement !== from) focus(from)
        const direction = DIRECTIONS[button]
        if (!direction) continue
        move(menu, from, direction)
        clearTimeout(repeat)
        const again = () => {
          if (!input.getPressed().has(button)) return
          step(direction)
          repeat = setTimeout(again, REPEAT_INTERVAL_MS)
        }
        repeat = setTimeout(again, REPEAT_DELAY_MS)
      }

      for (const button of up) {
        if (!armed.delete(button) || !activeRef.current) continue
        if (button === 'a') current()?.click()
        else if (button === 'b') goBack(menu, current())
      }
    }

    menu.addEventListener('focusin', onFocusIn)
    const unsubscribe = input.subscribe(onInput)
    return () => {
      unsubscribe()
      observer.disconnect()
      menu.removeEventListener('focusin', onFocusIn)
      clearTimeout(repeat)
    }
  }, [input, menuRef])

  return {
    navigating: active,
    // Touching or clicking the menu itself hides the joypad's focus ring.
    onPointerDown: hideRing,
    onKeyDown: (event: KeyboardEvent) => {
      // The keyboard shows its own focus ring (:focus-visible).
      hideRing()
      if (event.key === 'Escape' && menuRef.current) {
        event.preventDefault()
        goBack(menuRef.current, event.target instanceof HTMLElement ? event.target : null)
        return
      }
      // Enter turns a switch over, as Space does.
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
        if (event.target.type === 'checkbox') {
          event.preventDefault()
          event.target.click()
        }
        return
      }
      const direction = ARROW_KEYS[event.key]
      const menu = menuRef.current
      if (!direction || !menu || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      // Left/right within a choice changes it, as radio buttons do.
      if (isRadio(target) && (direction === 'left' || direction === 'right')) return
      // Elsewhere, with nothing that way, the key keeps its default
      // (scrolling); up/down never change a choice.
      if (move(menu, target, direction) || isRadio(target)) event.preventDefault()
    },
  }
}
