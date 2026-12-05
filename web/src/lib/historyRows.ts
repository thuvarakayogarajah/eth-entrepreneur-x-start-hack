// The vaccination history shown per vaccine: what is recorded, what the results still need.
import { EMPTY_RECORD, type History, type VaccineHistory } from '@/lib/history'
import { VACCINES, type Assessment, type Vaccine } from '@/lib/rules'

export type HistoryRow = {
  v: Vaccine
  rec: VaccineHistory
  /** Confirmed as never given (0 doses). */
  none: boolean
  /** "Vaccinated" was chosen (a record other than 0 doses), even while its fields are still empty. */
  vaccinated: boolean
  /** The recommendation for this vaccine says "information missing": something must be entered. */
  needed: boolean
}

export function historyRows(h: History, missing: readonly Vaccine[]): HistoryRow[] {
  return VACCINES.map(v => {
    const rec = h[v] ?? EMPTY_RECORD
    return { v, rec, none: rec.count === 0, vaccinated: !!h[v] && rec.count !== 0, needed: missing.includes(v) }
  })
}

/**
 * The result is missing information because of the history (no dose on record, or no date), not because a
 * risk question is still open: only then does the history row get marked.
 */
export const needsHistory = (a: Pick<Assessment, 'label' | 'reasons'>) =>
  a.label === 'missing' && a.reasons.some(r => r.key === 'r.noEntry' || r.key === 'r.nodate')
