// Light / dark mode, switched with one button. Until someone chooses, the device setting decides the start;
// the choice is then remembered on this device (a UI preference, not patient data). Printing always uses the
// light palette (index.css).
export type Theme = 'light' | 'dark'

const KEY = 'vaccnav.theme'

/** The remembered choice, or null when none was made (or storage is unavailable). */
export function readThemePref(storage: Pick<Storage, 'getItem'> = localStorage): Theme | null {
  try {
    const v = storage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : null
  } catch {
    return null
  }
}

export function writeThemePref(theme: Theme, storage: Pick<Storage, 'setItem'> = localStorage) {
  try {
    storage.setItem(KEY, theme)
  } catch {
    // Storage unavailable: the choice simply is not remembered.
  }
}

export const initialTheme = (stored: Theme | null, systemDark: boolean): Theme => stored ?? (systemDark ? 'dark' : 'light')

export const nextTheme = (theme: Theme): Theme => (theme === 'dark' ? 'light' : 'dark')

export const currentTheme = () => initialTheme(readThemePref(), window.matchMedia('(prefers-color-scheme: dark)').matches)

/** Put the .dark class (shadcn) on <html>. */
export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
}
