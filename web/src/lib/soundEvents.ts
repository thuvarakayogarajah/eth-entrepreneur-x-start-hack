// When UI sounds play. Sounds confirm what the pharmacist did; no result (status, coverage, permission,
// doctor needed) ever makes a sound, so nobody nearby can hear an outcome. See sound-design/README.md.
import type { SoundId } from '@/lib/sound'

/** True only on the change from false to true (an error appearing, not every render while it lasts). */
export const rose = (prev: boolean, next: boolean) => !prev && next

export function newItems<T>(prev: readonly T[], next: readonly T[]): T[] {
  return next.filter(x => !prev.includes(x))
}

/** Returns true at most once per `ms`. */
export function createRateLimit(ms: number, now: () => number = () => performance.now()) {
  let last = -Infinity
  return () => {
    const t = now()
    if (t - last < ms) return false
    last = t
    return true
  }
}

/** Every place that plays a sound (documentation, and the privacy test). */
export const SOUND_TRIGGERS: readonly { where: string; sound: SoundId }[] = Object.freeze([
  { where: 'RiskQuestion answer set', sound: 'tap' },
  { where: 'RiskQuestion answer cleared', sound: 'tap-off' },
  { where: 'ResultsPanel row opened / VaccineRow calculation shown', sound: 'expand' },
  { where: 'ResultsPanel row closed / VaccineRow calculation hidden', sound: 'collapse' },
  { where: 'App canton picked, example loaded', sound: 'confirm' },
  { where: 'CameraCapture photo taken', sound: 'shutter' },
  { where: 'HistoryCard photo added', sound: 'attach' },
  { where: 'CameraCapture camera blocked', sound: 'error' },
  { where: 'App engine unreachable (rises)', sound: 'error' },
  { where: 'ResultsPanel show to patient / 3D view opened', sound: 'present' },
  { where: 'PatientView back / 3D view closed', sound: 'dismiss' },
  { where: 'PatientView print', sound: 'print' },
  { where: 'App new person (data cleared)', sound: 'clear' },
  { where: 'App undo new person', sound: 'undo' },
])
