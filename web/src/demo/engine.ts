// DEMO ONLY: placeholder vaccination rules running in the browser, ported from the "Vaccine Navigator.html" prototype.
// The real decisions will come from the C# rules engine (/api). Keep the output shape (status + message codes)
// so the UI can switch to the API without changes. The cantonal table is real (data/cantons.json).
import cantonTable from '@data/cantons.json'

export const VACCINES = [
  'influenza',
  'covid19',
  'tbe',
  'herpes_zoster',
  'dtp_booster',
  'pneumococcal',
  'meningococcal',
  'rsv',
] as const
export type Vaccine = (typeof VACCINES)[number]

/** Vaccines where the number of doses decides the status. */
export const NEEDS_DOSES: readonly Vaccine[] = ['tbe', 'herpes_zoster', 'pneumococcal']

/** "Today" for the data pack's fictional booklets (data pack README). */
export const REFERENCE_DATE = '2026-12-05'

export type Status = 'DUE' | 'NOT_DUE' | 'DOCTOR' | 'UNKNOWN'
export type BookletLabel =
  | 'uptodate'
  | 'booster'
  | 'seasonal'
  | 'catchup'
  | 'missing'
  | 'norule'
  | 'notapp'
  | 'DOCTOR'

/** A translatable message: i18n key plus parameters. ISO dates (yyyy-mm-dd) are formatted by the UI. */
export type Msg = { key: string; params?: Record<string, string | number> }

export type Person = {
  age: number | null
  canton: string
  pregnant: boolean
  immunodeficient: boolean
  chronic: boolean
}

export type History = {
  unknown: boolean
  /** ISO date of the most recent dose. */
  last: string
  doses: number | null
}

export type Evaluation = { status: Status; reasons: Msg[]; calc: Msg[]; next?: string }

export type CantonSource = {
  title: string
  url: string
  date: string
  note: string | null
  generalConditions: string
  pharmaSuisse: string
  differs: boolean
}

export type PharmacyDecision = { ok: boolean | null; msgs: Msg[]; sources: CantonSource[] }

// ---------------------------------------------------------------- canton table (real data)

type CantonRule = {
  permission: 'allowed' | 'not_in_cantonal_list' | 'follow_up_doses_only'
  minAge: number | null
  note: string | null
  pharmaSuisse: string
  permissionDiffersFromPharmaSuisse: boolean
  source: { title: string; url: string; date: string }
}
type Canton = {
  code: string
  name: string
  generalConditions: string
  vaccines: Record<Vaccine, CantonRule>
}

export const CANTONS = (cantonTable.cantons as unknown as Canton[]).map(c => ({ code: c.code, name: c.name }))
const byCode = new Map((cantonTable.cantons as unknown as Canton[]).map(c => [c.code, c]))

// ---------------------------------------------------------------- dates

export function parseIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function toIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
function addYears(d: Date, n: number) {
  const r = new Date(d)
  r.setFullYear(r.getFullYear() + n)
  return r
}
function addMonths(d: Date, n: number) {
  const r = new Date(d)
  r.setMonth(r.getMonth() + n)
  return r
}
function seasonStart(now: Date) {
  const y = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1
  return new Date(y, 8, 1)
}

// ---------------------------------------------------------------- placeholder rules

export function evaluate(v: Vaccine, p: Person, h: History, today = REFERENCE_DATE): Evaluation {
  const now = parseIso(today)
  const reasons: Msg[] = []
  const calc: Msg[] = []
  const age = p.age ?? 0
  const last = h.last ? parseIso(h.last) : null
  const doses = h.doses ?? 0
  const res = (status: Status, next?: Date): Evaluation => ({ status, reasons, calc, next: next && toIso(next) })
  const stop = (key: string, status: Status) => (reasons.push({ key }), res(status))

  if (age < 16) return stop('r.young', 'DOCTOR')
  if (h.unknown) return stop('r.hist', 'DOCTOR')
  if (p.pregnant) return stop('r.preg', 'DOCTOR')
  if (p.immunodeficient) return stop('r.imm', 'DOCTOR')
  const group = age >= 65 || p.chronic

  switch (v) {
    case 'meningococcal':
    case 'rsv':
      return stop('r.norule', 'UNKNOWN')

    case 'dtp_booster': {
      if (!last) return stop('r.nodate', 'UNKNOWN')
      const n = age >= 65 ? 10 : 20
      const next = addYears(last, n)
      const due = next <= now
      calc.push(
        { key: 'k.age', params: { a: age } },
        { key: 'k.interval', params: { n } },
        { key: 'k.add', params: { l: toIso(last), n, d: toIso(next) } },
        { key: 'k.today', params: { t: today, r: due ? 'k.due' : 'k.notdue' } },
      )
      reasons.push({ key: 'r.td', params: { n, d: toIso(next) } })
      return res(due ? 'DUE' : 'NOT_DUE', next)
    }

    case 'tbe': {
      if (doses < 1) return stop('r.fnone', 'DOCTOR')
      if (doses < 3) return (reasons.push({ key: 'r.fcatch', params: { n: doses } }), res('DOCTOR'))
      if (!last) return stop('r.nodate', 'UNKNOWN')
      const next = addYears(last, 10)
      const due = next <= now
      calc.push(
        { key: 'k.age', params: { a: age } },
        { key: 'k.intervalTbe' },
        { key: 'k.add', params: { l: toIso(last), n: 10, d: toIso(next) } },
        { key: 'k.today', params: { t: today, r: due ? 'k.due' : 'k.notdue' } },
      )
      reasons.push({ key: 'r.fb', params: { d: toIso(next) } })
      return res(due ? 'DUE' : 'NOT_DUE', next)
    }

    case 'influenza':
    case 'covid19': {
      if (!group) return stop('r.nogrp', 'NOT_DUE')
      reasons.push({ key: 'r.grp' })
      if (last && last >= seasonStart(now)) {
        reasons.push({ key: 'r.season', params: { d: toIso(last) } })
        return res('NOT_DUE')
      }
      return res('DUE')
    }

    case 'herpes_zoster': {
      if (age < 65) return stop('r.nogrp', 'NOT_DUE')
      if (doses >= 2) return stop('r.z2', 'NOT_DUE')
      if (doses === 1) {
        if (!last) return stop('r.nodate', 'UNKNOWN')
        const from = addMonths(last, 2)
        const to = addMonths(last, 6)
        const due = from <= now
        calc.push(
          { key: 'k.age', params: { a: age } },
          { key: 'k.zoster', params: { l: toIso(last), d1: toIso(from), d2: toIso(to) } },
          { key: 'k.today', params: { t: today, r: due ? 'k.due' : 'k.notdue' } },
        )
        reasons.push({ key: 'r.z1', params: { d1: toIso(from), d2: toIso(to) } })
        return res(due ? 'DUE' : 'NOT_DUE', from)
      }
      return stop('r.z0', 'DUE')
    }

    case 'pneumococcal':
      if (age < 65) return stop('r.nogrp', 'NOT_DUE')
      return doses >= 1 ? stop('r.p1', 'NOT_DUE') : stop('r.p0', 'DUE')
  }
}

/** May this pharmacy give the vaccine? Uses the real cantonal table; cantonal text prevails over pharmaSuisse. */
export function pharmacy(v: Vaccine, p: Person, h: History): PharmacyDecision {
  const age = p.age ?? 0
  if (age < 16) return { ok: false, msgs: [{ key: 'r.young' }], sources: [] }
  const canton = byCode.get(p.canton)
  if (!canton) return { ok: null, msgs: [{ key: 'c.unk' }], sources: [] }
  const rule = canton.vaccines[v]
  const sources: CantonSource[] = [
    {
      ...rule.source,
      note: rule.note,
      generalConditions: canton.generalConditions,
      pharmaSuisse: rule.pharmaSuisse,
      differs: rule.permissionDiffersFromPharmaSuisse,
    },
  ]
  const msgs: Msg[] = []
  let ok: boolean
  if (rule.permission === 'not_in_cantonal_list') {
    ok = false
    msgs.push({ key: 'c.notList' })
  } else if (rule.permission === 'follow_up_doses_only') {
    ok = (h.doses ?? 0) >= 1
    msgs.push({ key: ok ? 'c.followUpOk' : 'c.followUpFirst' })
  } else if (rule.minAge !== null && age < rule.minAge) {
    ok = false
    msgs.push({ key: 'c.min', params: { m: rule.minAge } })
  } else {
    ok = true
    msgs.push({ key: 'c.ok', params: { m: rule.minAge ?? 16 } })
  }
  if (rule.permissionDiffersFromPharmaSuisse) msgs.push({ key: 'c.differs' })
  return { ok, msgs, sources }
}

/** Booklet status per vaccine (Part B). */
export function bookletLabel(v: Vaccine, r: Evaluation): BookletLabel {
  const k = r.reasons[0]?.key ?? ''
  const l: BookletLabel =
    k === 'r.norule'
      ? 'norule'
      : k === 'r.nogrp'
        ? 'notapp'
        : ['r.fcatch', 'r.fnone', 'r.z0', 'r.z1', 'r.p0'].includes(k)
          ? 'catchup'
          : r.status === 'DUE'
            ? 'booster'
            : r.status === 'NOT_DUE'
              ? 'uptodate'
              : r.status === 'DOCTOR'
                ? 'DOCTOR'
                : 'missing'
  return l === 'booster' && (v === 'influenza' || v === 'covid19') ? 'seasonal' : l
}

export const LABEL_TONE: Record<BookletLabel, Status> = {
  uptodate: 'NOT_DUE',
  booster: 'DUE',
  seasonal: 'DUE',
  catchup: 'DUE',
  missing: 'UNKNOWN',
  norule: 'UNKNOWN',
  notapp: 'UNKNOWN',
  DOCTOR: 'DOCTOR',
}

export type Validation = 'err.age' | 'err.canton' | 'err.date' | null
export function validate(p: Person, last?: string): Validation {
  if (p.age === null || Number.isNaN(p.age) || p.age < 1 || p.age > 120) return 'err.age'
  if (!p.canton) return 'err.canton'
  if (last && last > REFERENCE_DATE) return 'err.date'
  return null
}
