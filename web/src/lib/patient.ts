import { REFERENCE_DATE, type HistoryEntry, type Person, type Vaccine } from '@/demo/engine'

/** Everything about the current patient. Lives in memory only and is cleared with "New patient". */
export type PatientState = {
  age: string
  pregnant: boolean
  immunodeficient: boolean
  chronic: boolean
  noRecord: boolean
  entries: HistoryEntry[]
  /** Vaccines the pharmacist confirmed were never given. */
  none: Vaccine[]
  photo: { url: string; name: string } | null
}

export const EMPTY_PATIENT: PatientState = {
  age: '',
  pregnant: false,
  immunodeficient: false,
  chronic: false,
  noRecord: false,
  entries: [],
  none: [],
  photo: null,
}

export function ageError(age: string): 'err.age' | null {
  const n = Number(age)
  return age === '' || !Number.isInteger(n) || n < 1 || n > 120 ? 'err.age' : null
}

export function toPerson(s: PatientState, canton: string): Person {
  return { age: Number(s.age), canton, pregnant: s.pregnant, immunodeficient: s.immunodeficient, chronic: s.chronic }
}

/** Entries the engine may use: dated and not after the reference date. */
export function validEntries(entries: HistoryEntry[]) {
  return entries.filter(e => e.d && e.d <= REFERENCE_DATE)
}

let nextId = 1
export const newEntryId = () => nextId++
