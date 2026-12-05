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
