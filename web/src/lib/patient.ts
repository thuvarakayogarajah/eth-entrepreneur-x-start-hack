import { EMPTY_REVIEW, type BookletResult, type BookletReview } from '@/lib/bookletApi'
import type { BookletPhoto } from '@/lib/bookletFiles'
import { REFERENCE_DATE, RISK_FLAGS, type AssessRequest, type HistoryEntry, type RiskFlag, type Vaccine } from '@/lib/rules'

/** Everything about the current patient. Lives in memory only and is cleared with "New patient". */
export type PatientState = {
  age: string
  /** Risk checks: true / false, or null while not asked yet (never assumed). */
  pregnant: boolean | null
  immunodeficient: boolean | null
  chronic: boolean | null
  /** Primary diphtheria/tetanus series complete? Asked by the engine only when fewer than 3 doses are documented. */
  dtpPrimary: boolean | null
  noRecord: boolean
  entries: HistoryEntry[]
  /** Vaccines the pharmacist confirmed were never given. */
  none: Vaccine[]
  /** Booklet pages in page order (memory only). */
  photos: BookletPhoto[]
  /** What the reader found on them; cleared when the pages change. */
  booklet: BookletResult | null
  /** The pharmacist's check of that reading; reset with it. */
  review: BookletReview
}

export const EMPTY_PATIENT: PatientState = {
  age: '',
  pregnant: null,
  immunodeficient: null,
  chronic: null,
  dtpPrimary: null,
  noRecord: false,
  entries: [],
  none: [],
  photos: [],
  booklet: null,
  review: EMPTY_REVIEW,
}

export function ageError(age: string): 'err.age' | null {
  const n = Number(age)
  return age === '' || !Number.isInteger(n) || n < 1 || n > 120 ? 'err.age' : null
}

/** The request for the rules engine. Unanswered risk checks stay null: the engine asks instead of assuming. */
export function toRequest(s: PatientState, canton: string): AssessRequest {
  return {
    age: Number(s.age),
    canton,
    pregnant: s.pregnant,
    immunodeficient: s.immunodeficient,
    chronic: s.chronic,
    dtpPrimary: s.dtpPrimary,
    noRecord: s.noRecord,
    entries: validEntries(s.entries).map(e => ({ vaccine: e.v, date: e.d, dose: e.n })),
    none: s.none,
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
