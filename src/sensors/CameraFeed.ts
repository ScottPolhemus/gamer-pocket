import { CAMERA_HEIGHT, CAMERA_WIDTH } from '../emulator/types.ts'

export type CameraFacing = 'user' | 'environment'

/** Frames sent to the emulator per second (the Game Boy Camera shoots ~15). */
const FRAME_RATE = 30

export interface CameraFeedOptions {
  /** Receives each frame as luminance (see EmulatorCore.setCameraImage); null when stopped. */
  onFrame: (pixels: Uint8Array<ArrayBuffer> | null) => void
  /** A short message for the player. */
  onNotice?: (message: string) => void
}

/**
 * Streams the device's camera (getUserMedia) to a Game Boy Camera cartridge:
 * each frame is cropped to fill the sensor, mirrored for the front camera
 * like a mirror, and reduced to CAMERA_WIDTH × CAMERA_HEIGHT luminance.
 */
export class CameraFeed {
  private readonly options: CameraFeedOptions
  private readonly canvas: HTMLCanvasElement
  private readonly context: CanvasRenderingContext2D
  private stream: MediaStream | null = null
  private video: HTMLVideoElement | null = null
  private facing: CameraFacing | null = null
  /** Counts start/stop calls, so a stream that opens after stop() is closed. */
  private session = 0
  private frameHandle: number | null = null
  private lastFrame = 0

  constructor(options: CameraFeedOptions) {
    this.options = options
    this.canvas = document.createElement('canvas')
    this.canvas.width = CAMERA_WIDTH
    this.canvas.height = CAMERA_HEIGHT
    const context = this.canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('No 2D canvas context')
    this.context = context
  }

  /** Starts (or switches to) a camera. Errors are reported as notices. */
  async start(facing: CameraFacing): Promise<void> {
    if (this.facing === facing) return
    this.stop()
    this.facing = facing
    const session = this.session

    // A failed start is retried the next time the game is resumed.
    const fail = (message: string) => {
      if (session !== this.session) return
      this.stop()
      this.options.onNotice?.(message)
    }

    if (!(navigator.mediaDevices as MediaDevices | undefined)?.getUserMedia) {
      fail('The camera isn’t available in this browser')
      return
    }

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 320 }, height: { ideal: 240 } },
      })
    } catch (error) {
      fail(cameraErrorMessage(error))
      return
    }
    if (session !== this.session) {
      stopTracks(stream)
      return
    }

    // Safari only plays inline, muted video that is in the document.
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.setAttribute('aria-hidden', 'true')
    Object.assign(video.style, {
      position: 'fixed',
      width: '1px',
      height: '1px',
      opacity: '0',
      pointerEvents: 'none',
    })
    video.srcObject = stream
    document.body.append(video)
    this.stream = stream
    this.video = video
    try {
      await video.play()
    } catch (error) {
      fail(cameraErrorMessage(error))
      return
    }
    if (session === this.session) this.scheduleFrame()
  }

  stop(): void {
    this.session++
    if (this.frameHandle !== null) cancelAnimationFrame(this.frameHandle)
    this.frameHandle = null
    if (this.stream) stopTracks(this.stream)
    this.video?.remove()
    const wasStreaming = this.stream !== null
    this.stream = null
    this.video = null
    this.facing = null
    if (wasStreaming) this.options.onFrame(null)
  }

  private scheduleFrame(): void {
    this.frameHandle = requestAnimationFrame((time) => {
      this.frameHandle = null
      if (!this.video) return
      if (time - this.lastFrame >= 1000 / FRAME_RATE - 2) {
        this.lastFrame = time
        this.captureFrame(this.video)
      }
      this.scheduleFrame()
    })
  }

  private captureFrame(video: HTMLVideoElement): void {
    const { videoWidth: width, videoHeight: height } = video
    if (!width || !height) return
    const { context } = this

    // Crop to the sensor's aspect ratio (cover), centred.
    const scale = Math.max(CAMERA_WIDTH / width, CAMERA_HEIGHT / height)
    const cropWidth = CAMERA_WIDTH / scale
    const cropHeight = CAMERA_HEIGHT / scale
    context.save()
    if (this.facing === 'user') {
      context.translate(CAMERA_WIDTH, 0)
      context.scale(-1, 1)
    }
    context.drawImage(
      video,
      (width - cropWidth) / 2,
      (height - cropHeight) / 2,
      cropWidth,
      cropHeight,
      0,
      0,
      CAMERA_WIDTH,
      CAMERA_HEIGHT,
    )
    context.restore()

    const rgba = context.getImageData(0, 0, CAMERA_WIDTH, CAMERA_HEIGHT).data
    this.options.onFrame(toLuminance(rgba))
  }
}

/** Rec. 601 luma of RGBA pixels. */
export function toLuminance(rgba: Uint8ClampedArray): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(rgba.length / 4)
  for (let i = 0; i < pixels.length; i++) {
    const r = rgba[i * 4] ?? 0
    const g = rgba[i * 4 + 1] ?? 0
    const b = rgba[i * 4 + 2] ?? 0
    pixels[i] = (r * 299 + g * 587 + b * 114 + 500) / 1000
  }
  return pixels
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}

function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') return 'Camera access was denied'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found'
  return 'The camera couldn’t be started'
}
