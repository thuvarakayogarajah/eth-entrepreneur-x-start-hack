import { EMPTY_REVIEW, type BookletResult, type BookletReview } from '@/lib/bookletApi'
import type { BookletPhoto } from '@/lib/bookletFiles'
import { REFERENCE_DATE, RISK_FLAGS, type AssessRequest, type HistoryEntry, type RiskFlag, type Situation, type Vaccine } from '@/lib/rules'

/** Everything about the current patient. Lives in memory only and is cleared with "New patient". */
export type PatientState = {
  age: string
  /** Risk checks: true / false, or null while not asked yet (never assumed). */
  pregnant: boolean | null
  immunodeficient: boolean | null
  chronic: boolean | null
  /** Primary diphtheria/tetanus series complete? Asked by the engine only when fewer than 3 doses are documented. */
  dtpPrimary: boolean | null
  /** Autoimmune disease? Asked by the engine only in cantons that exclude it from pharmacy vaccination. */
  autoimmune: boolean | null
  /** Special situations ticked at the counter (e.g. tetanus after an injury). */
  situations: Situation[]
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
  /** Birth date from the confirmed booklet (yyyy-mm-dd), null when none. */
  birthdate: string | null
}

export const EMPTY_PATIENT: PatientState = {
  age: '',
  pregnant: null,
  immunodeficient: null,
  chronic: null,
  dtpPrimary: null,
  autoimmune: null,
  situations: [],
  noRecord: false,
  entries: [],
  none: [],
  photos: [],
  booklet: null,
  review: EMPTY_REVIEW,
  birthdate: null,
}

export function ageError(age: string): 'err.age' | null {
  const n = Number(age)
  return age === '' || !Number.isInteger(n) || n < 1 || n > 120 ? 'err.age' : null
}

/** Age in full years on a day (ISO dates), counted like the engine. */
export function ageOn(birth: string, day: string = REFERENCE_DATE) {
  const [by, bm, bd] = birth.split('-').map(Number)
  const [y, m, d] = day.split('-').map(Number)
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0)
}

/** The booklet's birth date is used only while it matches the age entered (the engine checks this too). */
export const birthdateFits = (s: PatientState) => !!s.birthdate && ageOn(s.birthdate) === Number(s.age)

/** The request for the rules engine. Unanswered risk checks stay null: the engine asks instead of assuming. */
export function toRequest(s: PatientState, canton: string): AssessRequest {
  return {
    age: Number(s.age),
    canton,
    pregnant: s.pregnant,
    immunodeficient: s.immunodeficient,
    chronic: s.chronic,
    dtpPrimary: s.dtpPrimary,
    autoimmune: s.autoimmune,
    situations: s.situations,
    noRecord: s.noRecord,
    entries: validEntries(s.entries).map(e => ({ vaccine: e.v, date: e.d, dose: e.n })),
    none: s.none,
    birthdate: birthdateFits(s) ? s.birthdate : null,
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
