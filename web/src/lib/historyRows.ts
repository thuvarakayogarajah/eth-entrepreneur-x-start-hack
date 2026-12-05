// The vaccination history shown per vaccine: what is recorded, what the results still need.
import { VACCINES, type HistoryEntry, type Vaccine } from '@/lib/rules'

export type HistoryRow = {
  v: Vaccine
  /** Newest first; a dose still being typed (no date yet) stays on top. */
  doses: HistoryEntry[]
  /** Confirmed as never given. */
  none: boolean
  /** The recommendation for this vaccine says "information missing": a dose (or "never given") is needed. */
  needed: boolean
}

export function historyRows(entries: HistoryEntry[], none: readonly Vaccine[], missing: readonly Vaccine[]): HistoryRow[] {
  return VACCINES.map(v => ({
    v,
    doses: entries.filter(e => e.v === v).sort((a, b) => (!a.d ? -1 : !b.d ? 1 : b.d.localeCompare(a.d))),
    none: none.includes(v),
    needed: missing.includes(v),
  }))
}
