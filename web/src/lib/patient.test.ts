import { expect, test } from 'vitest'

import { EMPTY_PATIENT, toRequest } from './patient'

test('vaccination record: not asked yet by default; only an explicit "no" counts as no record', () => {
  expect(EMPTY_PATIENT.noRecord).toBeNull()
  const req = (noRecord: boolean | null) => toRequest({ ...EMPTY_PATIENT, age: '70', noRecord }, 'VD').noRecord
  expect(req(null)).toBe(false)
  expect(req(false)).toBe(false)
  expect(req(true)).toBe(true)
})
