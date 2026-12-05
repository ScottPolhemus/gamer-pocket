import { createContext, use, useSyncExternalStore } from 'react'

import type { GameInput } from '../input/GameInput.ts'
import type { PlayerController, PlayerState } from '../player/PlayerController.ts'

export interface PlayerServices {
  controller: PlayerController
  input: GameInput
  /** The emulator's screen canvas (rendered by the worker). */
  screen: HTMLCanvasElement
}

export const PlayerContext = createContext<PlayerServices | null>(null)

export function usePlayerServices(): PlayerServices {
  const services = use(PlayerContext)
  if (!services) throw new Error('usePlayerServices must be used within PlayerContext')
  return services
}

export function usePlayerState(): PlayerState {
  const { controller } = usePlayerServices()
  return useSyncExternalStore(controller.subscribe, controller.getState)
}
