// Dates as typed at a Swiss counter: always day first (dd.mm.yyyy), whatever the browser's language.
// The app keeps ISO dates (yyyy-mm-dd); these functions convert between what is typed and ISO.
import { REFERENCE_DATE } from '@/lib/rules'

const pad = (n: number) => String(n).padStart(2, '0')

/** ISO date -> "dd.mm.yyyy" ('' stays ''). */
export function formatDayFirst(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${m[3]}.${m[2]}.${m[1]}` : ''
}

/**
 * Typed text -> ISO date, or null when it is not (yet) a whole real date. Day first, always:
 * "22.10.1992", "22/10/92", "22 10 92", and without separators "22101992" or "221092". A separator in an odd place
 * ("2210.92") is read by the digits alone. A two-digit year up to the reference year is 20yy, above it 19yy.
 */
export function parseDayFirst(text: string, today: string = REFERENCE_DATE): string | null {
  const t = text.trim()
  if (!t) return null
  let d: number, m: number, y: string
  const parts = /^(\d{1,2})[.\/\-\s,]+(\d{1,2})[.\/\-\s,]+(\d{2}|\d{4})\.?$/.exec(t)
  if (parts) {
    ;[d, m, y] = [Number(parts[1]), Number(parts[2]), parts[3]]
  } else {
    const digits = t.replace(/[.\/\-\s,]/g, '')
    if (!/^\d+$/.test(digits) || (digits.length !== 6 && digits.length !== 8)) return null
    ;[d, m, y] = [Number(digits.slice(0, 2)), Number(digits.slice(2, 4)), digits.slice(4)]
  }
  const yy = Number(today.slice(2, 4))
  const year = y.length === 4 ? Number(y) : Number(y) <= yy ? 2000 + Number(y) : 1900 + Number(y)
  const date = new Date(Date.UTC(year, m - 1, d))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return `${year}-${pad(m)}-${pad(d)}`
}

export type Precision = 'Day' | 'Month' | 'Year'

/** ISO date shown only as precisely as it is known: "2015", "06.2013" or "22.10.1992". */
export function formatPartial(iso: string, precision: Precision | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return ''
  if (precision === 'Year') return m[1]
  if (precision === 'Month') return `${m[2]}.${m[1]}`
  return `${m[3]}.${m[2]}.${m[1]}`
}

/**
 * Like parseDayFirst, but a booklet may give only a year ("2015") or a month ("6.2013"): the date is then the first day
 * of that year or month (as the booklet reader stores it), marked with its precision. Null when it is not (yet) a date.
 */
export function parsePartial(text: string, today: string = REFERENCE_DATE): { iso: string; precision: Precision } | null {
  const day = parseDayFirst(text, today)
  if (day) return { iso: day, precision: 'Day' }
  const t = text.trim()
  const thisYear = Number(today.slice(0, 4))
  const year = /^(\d{4})$/.exec(t)
  if (year) {
    const y = Number(year[1])
    return y >= 1900 && y <= thisYear ? { iso: `${y}-01-01`, precision: 'Year' } : null
  }
  const month = /^(\d{1,2})[.\/\-\s]+(\d{4})$/.exec(t)
  if (month) {
    const [mo, y] = [Number(month[1]), Number(month[2])]
    return mo >= 1 && mo <= 12 && y >= 1900 && y <= thisYear ? { iso: `${y}-${pad(mo)}-01`, precision: 'Month' } : null
  }
  return null
}
