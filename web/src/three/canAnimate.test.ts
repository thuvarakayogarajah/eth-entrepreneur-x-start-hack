import { expect, test } from 'vitest'

import { hasWebGL, shouldAnimate } from './canAnimate'

test('no WebGL when getContext returns null or throws', () => {
  expect(hasWebGL(() => ({ getContext: () => null }))).toBe(false)
  expect(
    hasWebGL(() => ({
      getContext: () => {
        throw new Error('blocked')
      },
    })),
  ).toBe(false)
  expect(hasWebGL(() => ({ getContext: (k: string) => (k === 'webgl' ? {} : null) }))).toBe(true)
})

test('reduced motion or no WebGL means posters', () => {
  expect(shouldAnimate({ reducedMotion: true, webgl: true })).toBe(false)
  expect(shouldAnimate({ reducedMotion: false, webgl: false })).toBe(false)
  expect(shouldAnimate({ reducedMotion: false, webgl: true })).toBe(true)
})

test('the WebGL probe releases its context right away', () => {
  let lost = 0
  const ctx = { getExtension: (n: string) => (n === 'WEBGL_lose_context' ? { loseContext: () => lost++ } : null) }
  expect(hasWebGL(() => ({ getContext: (k: string) => (k === 'webgl2' ? ctx : null) }))).toBe(true)
  expect(lost).toBe(1)
})
