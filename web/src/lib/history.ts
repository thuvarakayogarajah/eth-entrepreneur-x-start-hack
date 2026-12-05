// Vaccination history as the counter enters it: per vaccine, the date of the last dose and how many doses.
// The rules engine needs no other dates, except for TBE with exactly two doses: the third dose is due
// 6-12 months after the FIRST one, so that date is asked for too.
import { REFERENCE_DATE, VACCINES, type AssessRequest, type Vaccine } from '@/lib/rules'

export type VaccineHistory = {
  /** ISO date of the most recent dose ('' = not entered). */
  last: string
  /** Number of doses given; 0 = confirmed never vaccinated; null = not known. */
  count: number | null
  /** TBE with two doses only: ISO date of the first dose. */
  first: string
}
export type History = Partial<Record<Vaccine, VaccineHistory>>

export const EMPTY_RECORD: VaccineHistory = { last: '', count: null, first: '' }
/** "Vaccinated" was chosen: at least one dose, date still to enter. */
export const VACCINATED: VaccineHistory = { last: '', count: 1, first: '' }

export const MAX_DOSES = 10
/** +/- on the dose count: 1 to MAX_DOSES (none at all is "not vaccinated", not 0 here). */
export const stepCount = (count: number | null, d: number) => Math.min(MAX_DOSES, Math.max(1, (count ?? 1) + d))

const valid = (d: string) => !!d && d <= REFERENCE_DATE

export const needsFirstDate = (v: Vaccine, r: VaccineHistory) => v === 'tbe' && r.count === 2

/** Doses for the engine. The last dose carries the count as its dose number, which is how the engine counts doses. */
export function toEntries(h: History): AssessRequest['entries'] {
  return VACCINES.flatMap(v => {
    const r = h[v]
    if (!r || r.count === 0 || !valid(r.last)) return []
    const last = { vaccine: v, date: r.last, dose: r.count }
    return needsFirstDate(v, r) && valid(r.first) && r.first < r.last ? [{ vaccine: v, date: r.first, dose: 1 }, last] : [last]
  })
}

/** Vaccines confirmed as never given (0 doses). */
export const noneOf = (h: History): Vaccine[] => VACCINES.filter(v => h[v]?.count === 0)
