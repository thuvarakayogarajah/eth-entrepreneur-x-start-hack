import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { createHoverIntent } from './hoverIntent'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

test('activates only after the pointer rests for the delay', () => {
  const seen: boolean[] = []
  const h = createHoverIntent(150, v => seen.push(v))
  h.enter()
  vi.advanceTimersByTime(100)
  expect(seen).toEqual([])
  vi.advanceTimersByTime(60)
  expect(seen).toEqual([true])
})

test('passing over quickly never activates; leaving deactivates at once', () => {
  const seen: boolean[] = []
  const h = createHoverIntent(150, v => seen.push(v))
  h.enter()
  vi.advanceTimersByTime(80)
  h.leave()
  vi.advanceTimersByTime(500)
  expect(seen).toEqual([])
  h.enter()
  vi.advanceTimersByTime(200)
  h.leave()
  expect(seen).toEqual([true, false])
})

test('dispose cancels a pending activation', () => {
  const seen: boolean[] = []
  const h = createHoverIntent(150, v => seen.push(v))
  h.enter()
  h.dispose()
  vi.advanceTimersByTime(500)
  expect(seen).toEqual([])
})

test('the card hover delay is short enough to feel immediate', async () => {
  const { CARD_HOVER_DELAY } = await import('./hoverIntent')
  expect(CARD_HOVER_DELAY).toBeLessThanOrEqual(100)
})
