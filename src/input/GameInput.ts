import { buttonsToMask, type ButtonName } from '../emulator/types.ts'
import { CONTROL_GROUPS, type ControlGroupId } from './controlLayout.ts'
import { buttonsAt, type Point } from './hitTest.ts'
import { KEY_BINDINGS } from './keyboard.ts'

const FORM_FIELDS = 'input, select, textarea, [contenteditable]'

/**
 * Tracks keyboard and pointer (touch, mouse, pen) input and maps it to Game
 * Boy buttons. Each active pointer is hit-tested against the on-screen
 * controls, so sliding a finger across buttons and multi-touch both work.
 */
export class GameInput {
  private readonly groupElements = new Map<ControlGroupId, HTMLElement>()
  private readonly pointers = new Map<number, Point>()
  private readonly keys = new Set<string>()
  private readonly listeners = new Set<() => void>()
  private pressed: ReadonlySet<ButtonName> = new Set()

  private readonly onChange: (mask: number) => void

  /** `onChange` receives the joypad mask whenever it changes. */
  constructor(onChange: (mask: number) => void) {
    this.onChange = onChange
  }

  /** Registers the element a control group is drawn in (its hit area). */
  setGroupElement(id: ControlGroupId, element: HTMLElement | null): void {
    if (element) this.groupElements.set(id, element)
    else this.groupElements.delete(id)
  }

  getPressed = (): ReadonlySet<ButtonName> => this.pressed

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Listens for input on `target`. Returns a cleanup function. */
  connect(target: Window = window): () => void {
    const onPointer = (event: PointerEvent) => {
      const active =
        event.type !== 'pointerup' &&
        event.type !== 'pointercancel' &&
        (event.pointerType !== 'mouse' || (event.buttons & 1) === 1)
      if (active) this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      else if (!this.pointers.delete(event.pointerId)) return
      this.update()
    }

    const onKey = (event: KeyboardEvent) => {
      const button = KEY_BINDINGS[event.code]
      if (!button) return
      if (event.target instanceof Element && event.target.closest(FORM_FIELDS)) return
      if (event.type === 'keydown') this.keys.add(event.code)
      else this.keys.delete(event.code)
      event.preventDefault()
      this.update()
    }

    const reset = () => {
      this.pointers.clear()
      this.keys.clear()
      this.update()
    }

    const preventGesture = (event: Event) => {
      event.preventDefault()
    }

    const pointerEvents = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const
    for (const type of pointerEvents) target.addEventListener(type, onPointer)
    target.addEventListener('keydown', onKey)
    target.addEventListener('keyup', onKey)
    target.addEventListener('blur', reset)
    target.addEventListener('resize', reset)
    // Safari pinch-zoom.
    target.addEventListener('gesturestart', preventGesture)

    return () => {
      for (const type of pointerEvents) target.removeEventListener(type, onPointer)
      target.removeEventListener('keydown', onKey)
      target.removeEventListener('keyup', onKey)
      target.removeEventListener('blur', reset)
      target.removeEventListener('resize', reset)
      target.removeEventListener('gesturestart', preventGesture)
      reset()
    }
  }

  private update(): void {
    const next = new Set<ButtonName>()
    for (const code of this.keys) {
      const button = KEY_BINDINGS[code]
      if (button) next.add(button)
    }
    if (this.pointers.size) {
      for (const group of CONTROL_GROUPS) {
        const element = this.groupElements.get(group.id)
        if (!element) continue
        const rect = element.getBoundingClientRect()
        for (const point of this.pointers.values()) {
          for (const button of buttonsAt(point, group, rect)) next.add(button)
        }
      }
    }

    if (next.size === this.pressed.size && [...next].every((b) => this.pressed.has(b))) return
    this.pressed = next
    this.onChange(buttonsToMask(next))
    for (const listener of this.listeners) listener()
  }
}
