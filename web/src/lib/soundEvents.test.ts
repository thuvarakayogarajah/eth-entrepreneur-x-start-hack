import { expect, test } from 'vitest'

import { createRateLimit, newItems, rose, SOUND_TRIGGERS } from './soundEvents'

test('errors and questions sound only on change', () => {
  expect(rose(false, true)).toBe(true)
  expect(rose(true, true)).toBe(false)
  expect(rose(true, false)).toBe(false)
  expect(newItems(['pregnant'], ['pregnant'])).toEqual([])
  expect(newItems(['pregnant'], ['pregnant', 'chronic'])).toEqual(['chronic'])
  expect(newItems(['pregnant', 'chronic'], ['chronic'])).toEqual([])
})

test('attention is rate-limited to once per 2 s', () => {
  let t = 0
  const allow = createRateLimit(2000, () => t)
  expect(allow()).toBe(true)
  t = 1500
  expect(allow()).toBe(false)
  t = 2100
  expect(allow()).toBe(true)
})

test('privacy: no trigger is tied to a result', () => {
  expect(SOUND_TRIGGERS.length).toBeGreaterThan(10)
  for (const x of SOUND_TRIGGERS) expect(x.where).not.toMatch(/status|group|DUE|DOCTOR|UNKNOWN|coverage|pharmacy|stop/i)
  // Nothing plays while typing: follow-up questions appear as facts are typed, so they stay silent.
  expect(SOUND_TRIGGERS.some(x => /question/i.test(x.where) && x.sound === 'attention')).toBe(false)
  // Story sounds belong to the 3D stage only.
  expect(SOUND_TRIGGERS.some(x => x.sound.startsWith('dock-') || x.sound === 'resolve')).toBe(false)
})
