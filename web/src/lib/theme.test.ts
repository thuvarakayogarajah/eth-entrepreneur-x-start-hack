import { expect, test } from 'vitest'

import { isDark, nextTheme, readThemePref, writeThemePref } from './theme'

test('stored choice: light, dark or system (default system, also when storage fails or holds junk)', () => {
  expect(readThemePref({ getItem: () => null })).toBe('system')
  expect(readThemePref({ getItem: () => 'dark' })).toBe('dark')
  expect(readThemePref({ getItem: () => 'light' })).toBe('light')
  expect(readThemePref({ getItem: () => 'purple' })).toBe('system')
  expect(
    readThemePref({
      getItem: () => {
        throw new Error('blocked')
      },
    }),
  ).toBe('system')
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

test('system follows the device; light and dark override it', () => {
  expect(isDark('system', true)).toBe(true)
  expect(isDark('system', false)).toBe(false)
  expect(isDark('light', true)).toBe(false)
  expect(isDark('dark', false)).toBe(true)
})

test('the header button cycles system -> light -> dark -> system', () => {
  expect(nextTheme('system')).toBe('light')
  expect(nextTheme('light')).toBe('dark')
  expect(nextTheme('dark')).toBe('system')
})
