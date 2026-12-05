import { expect, test } from 'vitest'

import { historyRows } from './historyRows'

test('one row per core vaccine in a fixed order, doses newest first', () => {
  const rows = historyRows(
    [
      { id: 1, v: 'tbe', d: '2019-03-02', n: 3 },
      { id: 2, v: 'tbe', d: '2018-03-02', n: 2 },
      { id: 3, v: 'influenza', d: '2025-10-20', n: null },
    ],
    [],
    [],
  )
  expect(rows.map(r => r.v)).toEqual(['influenza', 'covid19', 'tbe', 'herpes_zoster', 'dtp_booster', 'pneumococcal', 'meningococcal', 'rsv'])
  expect(rows.find(r => r.v === 'tbe')!.doses.map(d => d.id)).toEqual([1, 2])
})

test('a dose being typed (no date yet) stays at the top of its vaccine', () => {
  const rows = historyRows([{ id: 1, v: 'tbe', d: '2019-03-02', n: 3 }, { id: 2, v: 'tbe', d: '', n: null }], [], [])
  expect(rows.find(r => r.v === 'tbe')!.doses.map(d => d.id)).toEqual([2, 1])
})

test('rows say what the results still need and what was confirmed as never given', () => {
  const rows = historyRows([], ['rsv'], ['herpes_zoster', 'pneumococcal'])
  const by = Object.fromEntries(rows.map(r => [r.v, r]))
  expect(by.herpes_zoster.needed).toBe(true)
  expect(by.influenza.needed).toBe(false)
  expect(by.rsv.none).toBe(true)
  expect(by.rsv.needed).toBe(false)
})
