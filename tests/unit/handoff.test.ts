import { expect, it, vi } from 'vitest'

import { handoffUrl, takeHandoff } from '../../src/player/handoff.ts'

it('carries a save file in the link’s fragment, and takes it out of the address', () => {
  const file = Uint8Array.from({ length: 300 }, (_, i) => i % 256)
  const url = new URL(handoffUrl('https://gamer-pocket.example/app/', file))
  expect(url.origin + url.pathname).toBe('https://gamer-pocket.example/app/')
  expect(url.search).toBe('')

  const history = { replaceState: vi.fn() }
  expect(takeHandoff(url, history)).toEqual(file)
  expect(history.replaceState).toHaveBeenCalledWith(null, '', '/app/')
})

it('ignores links without a save', () => {
  const history = { replaceState: vi.fn() }
  expect(takeHandoff(new URL('https://gamer-pocket.example/#other'), history)).toBeNull()
  expect(history.replaceState).not.toHaveBeenCalled()
})
