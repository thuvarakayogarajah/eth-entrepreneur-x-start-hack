// The vaccination history shown per vaccine: what is recorded, what the results still need.
import { EMPTY_RECORD, type History, type VaccineHistory } from '@/lib/history'
import { VACCINES, type Vaccine } from '@/lib/rules'

export type HistoryRow = {
  v: Vaccine
  rec: VaccineHistory
  /** Confirmed as never given (0 doses). */
  none: boolean
  /** The recommendation for this vaccine says "information missing": something must be entered. */
  needed: boolean
}

export function historyRows(h: History, missing: readonly Vaccine[]): HistoryRow[] {
  return VACCINES.map(v => {
    const rec = h[v] ?? EMPTY_RECORD
    return { v, rec, none: rec.count === 0, needed: missing.includes(v) }
  })
}
