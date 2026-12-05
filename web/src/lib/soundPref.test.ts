import { expect, test } from 'vitest'

import { readSoundPref, writeSoundPref } from './soundPref'

test('default off, on only for "on", off when storage throws', () => {
  expect(readSoundPref({ getItem: () => null })).toBe(false)
  expect(readSoundPref({ getItem: () => 'on' })).toBe(true)
  expect(readSoundPref({ getItem: () => 'yes' })).toBe(false)
  expect(
    readSoundPref({
      getItem: () => {
        throw new Error('blocked')
      },
    }),
  ).toBe(false)
  expect(() =>
    writeSoundPref(true, {
      setItem: () => {
        throw new Error('quota')
      },
    }),
  ).not.toThrow()
})

test('writes "on" / "off"', () => {
  const store: Record<string, string> = {}
  writeSoundPref(true, { setItem: (k, v) => (store[k] = v) })
  expect(store['vaccnav.sound']).toBe('on')
  writeSoundPref(false, { setItem: (k, v) => (store[k] = v) })
  expect(store['vaccnav.sound']).toBe('off')
})
