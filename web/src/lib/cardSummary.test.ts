import { expect, test } from 'vitest'

import type { Assessment } from './rules'
import { cardSummary } from './cardSummary'

const base: Assessment = {
  v: 'influenza',
  coverage: { key: 'cov.check' },
  label: 'seasonal',
  group: 'today',
  reasons: [{ key: 'r.grp' }, { key: 'r.season' }],
  calc: [],
  sources: [],
  next: null,
  latest: null,
  pharmacy: { ok: true, msgs: [], sources: [] },
  actionable: true,
  doses: 1,
  last: '2025-10-20',
}

test('compact card keeps the first reason, the pharmacy answer and the next date only', () => {
  expect(cardSummary({ ...base, next: '2027-01-05', latest: '2027-03-01' })).toEqual({
    reason: { key: 'r.grp' },
    pharmacy: true,
    notCovered: false,
    next: { from: '2027-01-05', to: '2027-03-01' },
  })
})

test('no pharmacy answer when nothing is to be given; not-covered only with a source', () => {
  const s = cardSummary({ ...base, actionable: false, reasons: [], coverage: { key: 'cov.rsvNotCovered', source: { doc: 'D05', title: '', version: '', url: null, page: 11 } } })
  expect(s.pharmacy).toBe(false)
  expect(s.reason).toBeNull()
  expect(s.notCovered).toBe(true)
  expect(s.next).toBeNull()
})
