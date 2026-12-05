// Light / dark mode. "system" follows the device setting; the choice is remembered on this device
// (a UI preference, not patient data). Printing always uses the light palette (index.css).
export const THEMES = ['system', 'light', 'dark'] as const
export type ThemePref = (typeof THEMES)[number]

const KEY = 'vaccnav.theme'

export function readThemePref(storage: Pick<Storage, 'getItem'> = localStorage): ThemePref {
  try {
    const v = storage.getItem(KEY)
    return (THEMES as readonly string[]).includes(v ?? '') ? (v as ThemePref) : 'system'
  } catch {
    return 'system'
  }
}

export function writeThemePref(pref: ThemePref, storage: Pick<Storage, 'setItem'> = localStorage) {
  try {
    storage.setItem(KEY, pref)
  } catch {
    // Storage unavailable: the choice simply is not remembered.
  }
}

export const isDark = (pref: ThemePref, systemDark: boolean) => pref === 'dark' || (pref === 'system' && systemDark)

export const nextTheme = (pref: ThemePref): ThemePref => THEMES[(THEMES.indexOf(pref) + 1) % THEMES.length]

const media = () => window.matchMedia('(prefers-color-scheme: dark)')

/** Put the .dark class (shadcn) on <html> for this choice. */
export function applyTheme(pref: ThemePref) {
  document.documentElement.classList.toggle('dark', isDark(pref, media().matches))
}

/** Re-apply when the device setting changes (matters for "system"). Returns an unsubscribe function. */
export function followSystem(getPref: () => ThemePref) {
  const m = media()
  const on = () => applyTheme(getPref())
  m.addEventListener('change', on)
  return () => m.removeEventListener('change', on)
}
