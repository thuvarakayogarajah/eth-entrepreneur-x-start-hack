import { expect, test } from 'vitest'

import { historyRows } from './historyRows'

test('one row per core vaccine in a fixed order, with its record', () => {
  const rows = historyRows({ tbe: { last: '2019-03-02', count: 3, first: '' } }, [])
  expect(rows.map(r => r.v)).toEqual(['influenza', 'covid19', 'tbe', 'herpes_zoster', 'dtp_booster', 'pneumococcal', 'meningococcal', 'rsv'])
  expect(rows.find(r => r.v === 'tbe')!.rec).toEqual({ last: '2019-03-02', count: 3, first: '' })
  expect(rows.find(r => r.v === 'covid19')!.rec).toEqual({ last: '', count: null, first: '' })
})

test('rows say what the results still need and what was confirmed as never given', () => {
  const rows = historyRows({ rsv: { last: '', count: 0, first: '' } }, ['herpes_zoster', 'pneumococcal'])
  const by = Object.fromEntries(rows.map(r => [r.v, r]))
  expect(by.herpes_zoster.needed).toBe(true)
  expect(by.influenza.needed).toBe(false)
  expect(by.rsv.none).toBe(true)
  expect(by.rsv.needed).toBe(false)
})
