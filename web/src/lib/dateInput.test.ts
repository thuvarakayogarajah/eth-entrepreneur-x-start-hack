import { expect, test } from 'vitest'

import { formatDayFirst, formatPartial, parseDayFirst, parsePartial } from './dateInput'

test('day first, always: never month first', () => {
  expect(parseDayFirst('22.10.1992')).toBe('1992-10-22')
  expect(parseDayFirst('03.04.2015')).toBe('2015-04-03')
  expect(parseDayFirst('3.4.15')).toBe('2015-04-03')
  expect(parseDayFirst('12/06/21')).toBe('2021-06-12')
  expect(parseDayFirst('12 6 2021')).toBe('2021-06-12')
  // 10.12 is the 10th of December, never October 12th.
  expect(parseDayFirst('10.12.2020')).toBe('2020-12-10')
})

test('without separators, or a separator in an odd place', () => {
  expect(parseDayFirst('22101992')).toBe('1992-10-22')
  expect(parseDayFirst('221092')).toBe('1992-10-22')
  expect(parseDayFirst('2210.92')).toBe('1992-10-22')
})

test('two-digit years: up to the reference year 20yy, above it 19yy', () => {
  expect(parseDayFirst('1.1.26')).toBe('2026-01-01')
  expect(parseDayFirst('1.1.27')).toBe('1927-01-01')
})

test('not a whole real date: null (still typing or a mistake)', () => {
  expect(parseDayFirst('')).toBeNull()
  expect(parseDayFirst('22.10')).toBeNull()
  expect(parseDayFirst('31.02.2020')).toBeNull()
  expect(parseDayFirst('10.13.2020')).toBeNull()
  expect(parseDayFirst('abc')).toBeNull()
})

test('ISO -> dd.mm.yyyy', () => {
  expect(formatDayFirst('1992-10-22')).toBe('22.10.1992')
  expect(formatDayFirst('')).toBe('')
})

test('booklets often give only a year or a month', () => {
  expect(parsePartial('2015')).toEqual({ iso: '2015-01-01', precision: 'Year' })
  expect(parsePartial('6.2013')).toEqual({ iso: '2013-06-01', precision: 'Month' })
  expect(parsePartial('06/2013')).toEqual({ iso: '2013-06-01', precision: 'Month' })
  expect(parsePartial('22.10.1992')).toEqual({ iso: '1992-10-22', precision: 'Day' })
  expect(parsePartial('2027')).toBeNull()
  expect(parsePartial('13.2013')).toBeNull()
  expect(formatPartial('2015-01-01', 'Year')).toBe('2015')
  expect(formatPartial('2013-06-01', 'Month')).toBe('06.2013')
  // A day field still wants a whole date.
  expect(parseDayFirst('2015')).toBeNull()
})
