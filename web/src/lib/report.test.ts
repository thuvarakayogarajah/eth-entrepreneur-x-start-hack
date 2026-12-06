import { expect, test } from 'vitest'

import type { Assessment } from './rules'
import { fact, reportRows, reportSources } from './report'

const a = (v: Assessment['v'], extra: Partial<Assessment> = {}): Assessment => ({
  v,
  coverage: { key: 'cov.check' },
  label: 'missing',
  group: 'missing',
  reasons: [],
  calc: [],
  sources: [],
  next: null,
  latest: null,
  pharmacy: { ok: true, msgs: [], sources: [] },
  actionable: false,
  doses: 0,
  last: null,
  ...extra,
})

test('one row per vaccine in the fixed order, with last dose, number of doses, group and next date', () => {
  const rows = reportRows([
    a('tbe', { group: 'done', last: '2019-03-02', doses: 3, next: '2029-03-02' }),
    a('influenza', { group: 'today', last: '2025-10-20', doses: 1 }),
  ])
  expect(rows.map(r => r.v)).toEqual(['influenza', 'tbe'])
  expect(rows[1]).toEqual({ v: 'tbe', last: '2019-03-02', doses: 3, group: 'done', next: '2029-03-02', latest: null })
  expect(rows[0].doses).toBe(1)
})

test('no dose on record shows as none, not as 0 doses', () => {
  expect(reportRows([a('rsv')])[0]).toMatchObject({ last: null, doses: null })
})

test('every document behind the answers, once each, in document order', () => {
  const src = (doc: string, page: number) => ({ doc, title: `T${doc}`, version: `V${doc}`, url: null, page, passage: 'x' })
  const s = reportSources([
    a('influenza', { sources: [src('D01', 15), src('D01', 25)] }),
    a('rsv', { sources: [src('D05', 6)], coverage: { key: 'cov.rsvNotCovered', source: src('D05', 11) } }),
    a('tbe', { sources: [src('D01', 22)] }),
  ])
  expect(s).toEqual([
    { doc: 'D01', title: 'TD01', version: 'VD01' },
    { doc: 'D05', title: 'TD05', version: 'VD05' },
  ])
  // A note shown on the sheet (e.g. side effects) adds its documents too.
  const withNote = reportSources([a('rsv', { sources: [src('D05', 6)] })], [{ key: 'n.sideEffects', sources: [src('D01', 43)] }])
  expect(withNote.map(x => x.doc)).toEqual(['D01', 'D05'])
})

test('risk answers: yes, no, or not asked (never assumed)', () => {
  expect(fact(true)).toBe('yes')
  expect(fact(false)).toBe('no')
  expect(fact(null)).toBe('notAsked')
})
