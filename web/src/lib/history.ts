// Vaccination history as the counter enters it: per vaccine, the date of the last dose and how many doses.
// The rules engine needs no other dates, except for TBE with exactly two doses: the third dose is due
// 6-12 months after the FIRST one, so that date is asked for too.
import type { CounterDose } from '@/lib/bookletApi'
import { REFERENCE_DATE, VACCINES, type AssessRequest, type Vaccine } from '@/lib/rules'

export type VaccineHistory = {
  /** ISO date of the most recent dose ('' = not entered). */
  last: string
  /** Number of doses given; 0 = confirmed never vaccinated; null = not known. */
  count: number | null
  /** TBE with two doses only: ISO date of the first dose. */
  first: string
  /** Taken from the confirmed booklet (replaced or dropped when the booklet is read again). */
  src?: 'booklet'
  /**
   * Meningococcal from the booklet: every dose with its serogroup ('acwy' / 'b', null = not known), since ACWY and B
   * are separate series. Sent as is instead of the summary; dropped when the pharmacist edits the record.
   */
  doses?: { date: string; dose: number | null; serogroup: string | null }[]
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
    if (r?.doses) return r.doses.filter(d => valid(d.date)).map(d => ({ vaccine: v, date: d.date, dose: d.dose, serogroup: d.serogroup }))
    if (!r || r.count === 0 || !valid(r.last)) return []
    const last = { vaccine: v, date: r.last, dose: r.count }
    return needsFirstDate(v, r) && valid(r.first) && r.first < r.last ? [{ vaccine: v, date: r.first, dose: 1 }, last] : [last]
  })
}

/** Vaccines confirmed as never given (0 doses). */
export const noneOf = (h: History): Vaccine[] => VACCINES.filter(v => h[v]?.count === 0)

/**
 * The doses confirmed from the booklet, summed up per vaccine the same way the engine counts them:
 * last date, number of doses (the larger of doses listed and highest dose number), first date.
 * Vaccines the booklet does not mention keep what was typed at the counter.
 */
export function fromBooklet(h: History, doses: CounterDose[]): History {
  const next: History = { ...withoutBooklet(h) }
  for (const v of VACCINES) {
    const own = doses.filter(d => d.vaccine === v && d.date).map(d => ({ date: d.date, n: Number(d.doseNumber) || 0 }))
    if (!own.length) continue
    const dates = own.map(d => d.date).sort()
    next[v] = {
      last: dates[dates.length - 1],
      count: Math.max(own.length, ...own.map(d => d.n)),
      first: dates[0],
      src: 'booklet',
      ...(v === 'meningococcal' && {
        doses: doses
          .filter(d => d.vaccine === v && d.date)
          .map(d => ({ date: d.date, dose: Number(d.doseNumber) || null, serogroup: d.serogroup ?? null })),
      }),
    }
  }
  return next
}

/** Drop what came from a previous booklet reading; keep what was typed. */
export function withoutBooklet(h: History): History {
  return Object.fromEntries(Object.entries(h).filter(([, r]) => r?.src !== 'booklet')) as History
}
