import type { BookletResult } from '@/lib/bookletApi'
import type { BookletPhoto } from '@/lib/bookletFiles'
import { REFERENCE_DATE, RISK_FLAGS, type HistoryEntry, type Person, type RiskFlag, type Vaccine } from '@/demo/engine'

/** Everything about the current patient. Lives in memory only and is cleared with "New patient". */
export type PatientState = {
  age: string
  /** Risk checks: true / false, or null while not asked yet (never assumed). */
  pregnant: boolean | null
  immunodeficient: boolean | null
  chronic: boolean | null
  noRecord: boolean
  entries: HistoryEntry[]
  /** Vaccines the pharmacist confirmed were never given. */
  none: Vaccine[]
  /** Booklet pages in page order (memory only). */
  photos: BookletPhoto[]
  /** What the reader found on them; cleared when the pages change. */
  booklet: BookletResult | null
}

export const EMPTY_PATIENT: PatientState = {
  age: '',
  pregnant: null,
  immunodeficient: null,
  chronic: null,
  noRecord: false,
  entries: [],
  none: [],
  photos: [],
  booklet: null,
}

export function ageError(age: string): 'err.age' | null {
  const n = Number(age)
  return age === '' || !Number.isInteger(n) || n < 1 || n > 120 ? 'err.age' : null
}

export function toPerson(s: PatientState, canton: string): Person {
  return {
    age: Number(s.age),
    canton,
    pregnant: s.pregnant === true,
    immunodeficient: s.immunodeficient === true,
    chronic: s.chronic === true,
  }
}

export function openQuestions(s: PatientState): RiskFlag[] {
  return RISK_FLAGS.filter(f => s[f] === null)
}

/** Entries the engine may use: dated and not after the reference date. */
export function validEntries(entries: HistoryEntry[]) {
  return entries.filter(e => e.d && e.d <= REFERENCE_DATE)
}

let nextId = 1
export const newEntryId = () => nextId++
