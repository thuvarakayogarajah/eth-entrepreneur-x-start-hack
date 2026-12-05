import { expect, test } from 'vitest'

import { needsFirstDate, noneOf, toEntries } from './history'

test('last date and number of doses become one entry (the dose number is the count)', () => {
  expect(toEntries({ influenza: { last: '2025-10-20', count: null, first: '' }, dtp_booster: { last: '2014-05-10', count: 4, first: '' } })).toEqual([
    { vaccine: 'influenza', date: '2025-10-20', dose: null },
    { vaccine: 'dtp_booster', date: '2014-05-10', dose: 4 },
  ])
})

test('no entry without a valid date: empty or after "today" (5.12.2026)', () => {
  expect(toEntries({ tbe: { last: '', count: 3, first: '' }, covid19: { last: '2027-01-01', count: 1, first: '' } })).toEqual([])
})

test('TBE with exactly 2 doses also sends the first dose (the third is due 6-12 months after it)', () => {
  expect(toEntries({ tbe: { last: '2026-04-01', count: 2, first: '2026-03-01' } })).toEqual([
    { vaccine: 'tbe', date: '2026-03-01', dose: 1 },
    { vaccine: 'tbe', date: '2026-04-01', dose: 2 },
  ])
  // A first date that is not before the last one is ignored.
  expect(toEntries({ tbe: { last: '2026-04-01', count: 2, first: '2026-05-01' } })).toHaveLength(1)
  expect(needsFirstDate('tbe', { last: '', count: 2, first: '' })).toBe(true)
  expect(needsFirstDate('tbe', { last: '', count: 3, first: '' })).toBe(false)
  expect(needsFirstDate('herpes_zoster', { last: '', count: 2, first: '' })).toBe(false)
})

test('0 doses means confirmed never vaccinated, and sends no entry', () => {
  const h = { pneumococcal: { last: '', count: 0, first: '' }, rsv: { last: '', count: null, first: '' } }
  expect(noneOf(h)).toEqual(['pneumococcal'])
  expect(toEntries(h)).toEqual([])
})

test('"vaccinated" starts at 1 dose; the stepper stays between 1 and 10 (0 is "not vaccinated")', async () => {
  const { VACCINATED, stepCount } = await import('./history')
  expect(VACCINATED).toEqual({ last: '', count: 1, first: '' })
  expect(stepCount(1, -1)).toBe(1)
  expect(stepCount(1, 1)).toBe(2)
  expect(stepCount(10, 1)).toBe(10)
  expect(stepCount(null, 1)).toBe(2)
})
