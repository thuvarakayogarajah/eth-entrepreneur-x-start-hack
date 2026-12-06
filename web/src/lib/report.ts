// Data for the patient report (patient view and its printed sheet): one row per vaccine, the documents
// behind the answers, and the person's facts as they were answered.
import { VACCINES, type Assessment, type Group, type Note, type Vaccine } from '@/lib/rules'

export type ReportRow = {
  v: Vaccine
  /** Last dose on record (ISO), null when none. */
  last: string | null
  /** Doses on record, null when none (shown as "–", never as 0). */
  doses: number | null
  group: Group
  next: string | null
  latest: string | null
}

export function reportRows(results: Assessment[]): ReportRow[] {
  return VACCINES.flatMap(v => {
    const a = results.find(r => r.v === v)
    if (!a) return []
    return [{ v, last: a.last, doses: a.doses > 0 ? a.doses : null, group: a.group, next: a.next, latest: a.latest }]
  })
}

export type ReportSource = { doc: string; title: string; version: string }

/** Every document the answers cite (rules, coverage and the notes shown), once each, in document order. */
export function reportSources(results: Assessment[], notes: Note[] = []): ReportSource[] {
  const docs = new Map<string, ReportSource>()
  const cited = [...results.flatMap(a => [...a.sources, ...(a.coverage.source ? [a.coverage.source] : [])]), ...notes.flatMap(n => n.sources)]
  for (const s of cited)
    if (!docs.has(s.doc)) docs.set(s.doc, { doc: s.doc, title: s.title, version: s.version })
  return [...docs.values()].sort((x, y) => x.doc.localeCompare(y.doc))
}

/** A risk answer as shown to the patient: never assumed, so "not asked" is its own value. */
export const fact = (v: boolean | null) => (v === true ? 'yes' : v === false ? 'no' : 'notAsked')
