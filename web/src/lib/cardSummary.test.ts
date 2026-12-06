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
    doctorForPerson: false,
    notCovered: false,
    next: { from: '2027-01-05', to: '2027-03-01' },
  })
})

test('the pharmacy answer is shown whatever the recommendation; missing information only affects the recommendation', () => {
  const missing = { ...base, label: 'missing' as const, group: 'missing' as const, actionable: false }
  expect(cardSummary({ ...missing, pharmacy: { ok: true, msgs: [{ key: 'c.ok' }], sources: [] } }).pharmacy).toBe(true)
  expect(cardSummary({ ...missing, pharmacy: { ok: false, msgs: [{ key: 'c.notList' }], sources: [] } }).pharmacy).toBe(false)
  expect(cardSummary({ ...missing, pharmacy: { ok: null, msgs: [{ key: 'c.unk' }], sources: [] } }).pharmacy).toBeNull()
})

test('not-covered only with a source; no reason or date when the engine gives none', () => {
  const s = cardSummary({ ...base, reasons: [], coverage: { key: 'cov.rsvNotCovered', source: { doc: 'D05', title: '', version: '', url: null, page: 11 } } })
  expect(s.reason).toBeNull()
  expect(s.notCovered).toBe(true)
  expect(s.next).toBeNull()
  // A cited "covered" answer is not a "not covered" chip.
  const covered = cardSummary({ ...base, coverage: { key: 'cov.flu65', source: { doc: 'D02', title: '', version: '', url: null, page: 6 } } })
  expect(covered.notCovered).toBe(false)
})

test('never "can be given here" when a doctor must decide for this person (pregnancy, immunodeficiency, no record)', () => {
  // The canton allows pharmacy vaccination in general, but this person needs a doctor first.
  const s = cardSummary({ ...base, label: 'DOCTOR', group: 'doctor', actionable: false, reasons: [{ key: 'r.preg' }], pharmacy: { ok: true, msgs: [{ key: 'c.ok' }], sources: [] } })
  expect(s.pharmacy).toBe(false)
  expect(s.doctorForPerson).toBe(true)
  expect(cardSummary(base).doctorForPerson).toBe(false)
})
