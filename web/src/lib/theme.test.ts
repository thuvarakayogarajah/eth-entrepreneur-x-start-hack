import { expect, test } from 'vitest'

import { initialTheme, nextTheme, readThemePref, writeThemePref } from './theme'

test('stored choice: light or dark; nothing (or junk, or blocked storage) means not chosen yet', () => {
  expect(readThemePref({ getItem: () => null })).toBeNull()
  expect(readThemePref({ getItem: () => 'dark' })).toBe('dark')
  expect(readThemePref({ getItem: () => 'light' })).toBe('light')
  expect(readThemePref({ getItem: () => 'system' })).toBeNull()
  expect(
    readThemePref({
      getItem: () => {
        throw new Error('blocked')
      },
    }),
  ).toBeNull()
  const store: Record<string, string> = {}
  writeThemePref('dark', { setItem: (k, v) => (store[k] = v) })
  expect(store['vaccnav.theme']).toBe('dark')
  expect(() =>
    writeThemePref('light', {
      setItem: () => {
        throw new Error('quota')
      },
    }),
  ).not.toThrow()
})

test('before any choice the device setting decides the start; a choice wins afterwards', () => {
  expect(initialTheme(null, true)).toBe('dark')
  expect(initialTheme(null, false)).toBe('light')
  expect(initialTheme('light', true)).toBe('light')
  expect(initialTheme('dark', false)).toBe('dark')
})

test('the button toggles between light and dark only', () => {
  expect(nextTheme('light')).toBe('dark')
  expect(nextTheme('dark')).toBe('light')
})
