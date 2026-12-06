import { buttonsToMask, type ButtonName } from '../emulator/types.ts'
import { CONTROL_GROUPS, type ControlGroupId } from './controlLayout.ts'
import { readGamepads } from './gamepad.ts'
import { buttonsAt, type Point } from './hitTest.ts'
import { KEY_BINDINGS } from './keyboard.ts'

const FORM_FIELDS = 'input, select, textarea, [contenteditable]'
/**
 * Where touches keep their default behaviour (clicks, scrolling, focus).
 * Elsewhere the page is a game controller, and touches are cancelled.
 */
const NATIVE_TOUCH = `${FORM_FIELDS}, button, label, a, [data-native-touch]`

export interface GameInputOptions {
  /**
   * A gamepad's right stick moved, from -1 to 1 (x right, y down; 0 at
   * rest). Tilt cartridges use it.
   */
  onStick?: (x: number, y: number) => void
  /**
   * A touch (not the mouse) pressed a button on the on-screen controls,
   * including by sliding onto it: for a haptic tick.
   */
  onTouchPress?: () => void
}

/**
 * Tracks keyboard, pointer (touch, mouse, pen) and gamepad input and maps it
 * to Game Boy buttons. Each active pointer is hit-tested against the
 * on-screen controls, so sliding a finger across buttons and multi-touch
 * both work. Gamepads (the Gamepad API) are polled every animation frame
 * while one is connected.
 */
export class GameInput {
  private readonly groupElements = new Map<ControlGroupId, HTMLElement>()
  private readonly pointers = new Map<number, Point>()
  /** The pointers in `pointers` that are touches (or pens), not the mouse. */
  private readonly touches = new Set<number>()
  /** Buttons pressed by touches, to notice new ones. */
  private touchPressed: ReadonlySet<ButtonName> = new Set()
  private readonly keys = new Set<string>()
  private readonly listeners = new Set<() => void>()
  private gamepadButtons: ReadonlySet<ButtonName> = new Set()
  private stick = { x: 0, y: 0 }
  private pressed: ReadonlySet<ButtonName> = new Set()
  private keyboardEnabled = true

  private readonly onChange: (mask: number) => void
  private readonly options: GameInputOptions

  /** `onChange` receives the joypad mask whenever it changes. */
  constructor(onChange: (mask: number) => void, options: GameInputOptions = {}) {
    this.onChange = onChange
    this.options = options
  }

  /** Registers the element a control group is drawn in (its hit area). */
  setGroupElement(id: ControlGroupId, element: HTMLElement | null): void {
    if (element) this.groupElements.set(id, element)
    else this.groupElements.delete(id)
  }

  getPressed = (): ReadonlySet<ButtonName> => this.pressed

  /**
   * Whether keys press joypad buttons. Off while a menu is showing, so keys
   * keep their usual behaviour there (Tab, Enter, Space, arrow keys).
   */
  setKeyboardEnabled(enabled: boolean): void {
    this.keyboardEnabled = enabled
    if (!enabled && this.keys.size) {
      this.keys.clear()
      this.update()
    }
  }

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
      if (active) {
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (event.pointerType !== 'mouse') this.touches.add(event.pointerId)
      } else {
        this.touches.delete(event.pointerId)
        if (!this.pointers.delete(event.pointerId)) return
      }
      this.update()
    }

    const onKey = (event: KeyboardEvent) => {
      const button = KEY_BINDINGS[event.code]
      if (!button || !this.keyboardEnabled) return
      if (event.target instanceof Element && event.target.closest(FORM_FIELDS)) return
      if (event.type === 'keydown') this.keys.add(event.code)
      else this.keys.delete(event.code)
      event.preventDefault()
      this.update()
    }

    const reset = () => {
      this.pointers.clear()
      this.touches.clear()
      this.keys.clear()
      this.update()
    }

    const preventGesture = (event: Event) => {
      event.preventDefault()
    }

    // Holding a touch shows iOS's text magnifier (even where nothing can be
    // selected) unless the touch is cancelled; pointer events still fire.
    const onTouchStart = (event: TouchEvent) => {
      if (event.target instanceof Element && event.target.closest(NATIVE_TOUCH)) return
      event.preventDefault()
    }

    const stopGamepads = this.connectGamepads(target)

    const pointerEvents = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const
    for (const type of pointerEvents) target.addEventListener(type, onPointer)
    target.addEventListener('keydown', onKey)
    target.addEventListener('keyup', onKey)
    target.addEventListener('blur', reset)
    target.addEventListener('resize', reset)
    // Safari pinch-zoom.
    target.addEventListener('gesturestart', preventGesture)
    target.addEventListener('touchstart', onTouchStart, { passive: false })

    return () => {
      for (const type of pointerEvents) target.removeEventListener(type, onPointer)
      target.removeEventListener('keydown', onKey)
      target.removeEventListener('keyup', onKey)
      target.removeEventListener('blur', reset)
      target.removeEventListener('resize', reset)
      target.removeEventListener('gesturestart', preventGesture)
      target.removeEventListener('touchstart', onTouchStart)
      stopGamepads()
      reset()
    }
  }

  /** Polls gamepads while any is connected. Returns a cleanup function. */
  private connectGamepads(target: Window): () => void {
    const { navigator } = target
    // Missing in insecure contexts and some embedded browsers.
    if (typeof (navigator.getGamepads as Navigator['getGamepads'] | undefined) !== 'function') {
      return () => undefined
    }
    let frame: number | null = null

    const poll = () => {
      frame = null
      const pads = navigator.getGamepads()
      const { buttons, stick } = readGamepads(pads)
      this.gamepadButtons = buttons
      this.update()
      if (stick.x !== this.stick.x || stick.y !== this.stick.y) {
        this.stick = stick
        this.options.onStick?.(stick.x, stick.y)
      }
      if (pads.some((pad) => pad?.connected)) frame = target.requestAnimationFrame(poll)
    }
    const startPolling = () => {
      frame ??= target.requestAnimationFrame(poll)
    }

    // Browsers only reveal a gamepad once it's used while the page is open.
    target.addEventListener('gamepadconnected', startPolling)
    // A disconnect is noticed by the next poll, which then stops.
    target.addEventListener('gamepaddisconnected', startPolling)
    startPolling()
    return () => {
      target.removeEventListener('gamepadconnected', startPolling)
      target.removeEventListener('gamepaddisconnected', startPolling)
      if (frame !== null) target.cancelAnimationFrame(frame)
      this.gamepadButtons = new Set()
    }
  }

  private update(): void {
    const next = new Set<ButtonName>(this.gamepadButtons)
    for (const code of this.keys) {
      const button = KEY_BINDINGS[code]
      if (button) next.add(button)
    }
    const touched = new Set<ButtonName>()
    if (this.pointers.size) {
      for (const group of CONTROL_GROUPS) {
        const element = this.groupElements.get(group.id)
        if (!element) continue
        const rect = element.getBoundingClientRect()
        for (const [id, point] of this.pointers) {
          for (const button of buttonsAt(point, group, rect)) {
            next.add(button)
            if (this.touches.has(id)) touched.add(button)
          }
        }
      }
    }

    const newTouch = [...touched].some((button) => !this.touchPressed.has(button))
    this.touchPressed = touched
    if (newTouch) this.options.onTouchPress?.()

    if (next.size === this.pressed.size && [...next].every((b) => this.pressed.has(b))) return
    this.pressed = next
    this.onChange(buttonsToMask(next))
    for (const listener of this.listeners) listener()
  }
}
