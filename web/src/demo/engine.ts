// DEMO: vaccination rules running in the browser, drafted from the official documents (every path cites its passage,
// see sources.ts) but not yet reviewed by a pharmacist.
// The real decisions will come from the C# rules engine (/api). Keep the output shape (status + message codes)
// so the UI can switch to the API without changes. The cantonal table is real (data/cantons.json).
import cantonTable from '@data/cantons.json'
import { cite, pointer, type PassageKey, type SourceRef } from './sources'

export type { SourceRef } from './sources'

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

export type Evaluation = { status: Status; reasons: Msg[]; calc: Msg[]; sources: SourceRef[]; next?: string }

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
function fullYearsBetween(from: Date, to: Date) {
  let years = to.getFullYear() - from.getFullYear()
  if (to.getMonth() < from.getMonth() || (to.getMonth() === from.getMonth() && to.getDate() < from.getDate())) years--
  return years
}
/** dT age bands from the vaccination plan: under 16, 16-24 (10 y), 25-64 (20 y), 65+ (10 y). */
function dtpBand(ageAtDose: number) {
  return ageAtDose < 16 ? 'Child' : ageAtDose <= 24 ? 'Young' : ageAtDose <= 64 ? 'Adult' : 'Senior'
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
  const sources: SourceRef[] = []
  const age = p.age ?? 0
  const last = h.last ? parseIso(h.last) : null
  const doses = h.doses ?? 0
  const res = (status: Status, next?: Date): Evaluation => ({ status, reasons, calc, sources, next: next && toIso(next) })
  const stop = (key: string, status: Status, ...refs: SourceRef[]) => (reasons.push({ key }), sources.push(...refs), res(status))
  const cites = (...keys: PassageKey[]) => sources.push(...keys.map(cite))
  const verdict = (due: boolean) => ({ key: 'k.today', params: { t: today, r: due ? 'k.due' : 'k.notdue' } })

  // Hard stops from the KLV commentary (D03): a doctor decides.
  if (age < 16) return stop('r.young', 'DOCTOR', cite('national.minAge'))
  if (h.unknown) return stop('r.hist', 'DOCTOR', cite('national.noRecord'))
  if (p.pregnant) return stop('r.preg', 'DOCTOR', cite('national.pregnancy'))
  if (p.immunodeficient) return stop('r.imm', 'DOCTOR', cite('national.immuno'))

  switch (v) {
    case 'meningococcal':
      // Adults: risk groups only (chapter 3.1 f) and catch-up up to the 20th birthday. Not encoded yet.
      return stop('r.norule', 'UNKNOWN', pointer('D01', 25), pointer('D01', 16))

    case 'rsv':
      return stop('r.norule', 'UNKNOWN', pointer('D05', 6))

    case 'dtp_booster': {
      if (!last) return stop('r.nodate', 'UNKNOWN')
      // The interval depends on the age when the last dose was given, not on today's age.
      // Without a birth date, that age is one of two values.
      const elapsed = fullYearsBetween(last, now)
      const ageAtDose = [age - elapsed - 1, age - elapsed]
      const bands = ageAtDose.map(dtpBand)
      cites('dtp.interval')
      calc.push(
        { key: 'k.age', params: { a: age } },
        { key: 'k.ageAtDose', params: { l: toIso(last), e: elapsed, g1: ageAtDose[0], g2: ageAtDose[1] } },
      )
      if (bands[0] !== bands[1]) {
        reasons.push({
          key: 'r.tdAmbiguous',
          params: { g1: ageAtDose[0], g2: ageAtDose[1], b1: `k.band${bands[0]}`, b2: `k.band${bands[1]}` },
        })
        return res('UNKNOWN')
      }
      if (bands[0] === 'Child') {
        // Last dose in childhood: the next booster is the one at 25; missed boosters are not repeated.
        const due = age >= 25
        cites('dtp.age25', 'dtp.noCatchUp')
        calc.push({ key: 'k.childNext' }, verdict(due))
        reasons.push({ key: 'r.td25' })
        return res(due ? 'DUE' : 'NOT_DUE')
      }
      if (bands[0] === 'Senior') cites('dtp.senior')
      const n = bands[0] === 'Adult' ? 20 : 10
      const next = addYears(last, n)
      const due = next <= now
      if (due) cites('dtp.noCatchUp')
      calc.push(
        { key: 'k.interval', params: { n, b: `k.band${bands[0]}` } },
        { key: 'k.add', params: { l: toIso(last), n, d: toIso(next) } },
        verdict(due),
      )
      reasons.push({ key: 'r.td', params: { n, d: toIso(next) } })
      return res(due ? 'DUE' : 'NOT_DUE', next)
    }

    case 'tbe': {
      // All of Switzerland except Ticino is a TBE risk area. For a pharmacy in Ticino, exposure decides.
      if (p.canton === 'TI') return stop('r.tbeTicino', 'UNKNOWN', cite('tbe.area'), cite('tbe.recommended'))
      cites('tbe.area', 'tbe.recommended')
      if (doses < 3) {
        cites('tbe.schedule')
        reasons.push({ key: doses === 0 ? 'r.fstart' : 'r.fcatch', params: { n: doses } })
        return res('DUE')
      }
      if (!last) return stop('r.nodate', 'UNKNOWN')
      cites('tbe.booster')
      const next = addYears(last, 10)
      const due = next <= now
      calc.push(
        { key: 'k.age', params: { a: age } },
        { key: 'k.intervalTbe' },
        { key: 'k.add', params: { l: toIso(last), n: 10, d: toIso(next) } },
        verdict(due),
      )
      reasons.push({ key: 'r.fb', params: { d: toIso(next) } })
      return res(due ? 'DUE' : 'NOT_DUE', next)
    }

    case 'influenza': {
      if (age < 65 && !p.chronic) return stop('r.nogrp', 'NOT_DUE', cite('influenza.age'))
      cites(age >= 65 ? 'influenza.age' : 'influenza.risk', 'influenza.repeat')
      reasons.push({ key: 'r.grp' })
      if (last && last >= seasonStart(now)) {
        reasons.push({ key: 'r.season', params: { d: toIso(last) } })
        return res('NOT_DUE')
      }
      return res('DUE')
    }

    case 'covid19': {
      if (age < 65) {
        return p.chronic
          ? stop('r.covidRisk', 'UNKNOWN', cite('covid19.age'))
          : stop('r.nogrp', 'NOT_DUE', cite('covid19.age'))
      }
      cites('covid19.age', 'covid19.interval')
      reasons.push({ key: 'r.covidAge' })
      if (!last) return res('DUE')
      // One dose, at the earliest six months after the last one.
      const from = addMonths(last, 6)
      const due = from <= now
      calc.push(
        { key: 'k.age', params: { a: age } },
        { key: 'k.covid', params: { l: toIso(last), d: toIso(from) } },
        verdict(due),
      )
      reasons.push({ key: due ? 'r.covidDue' : 'r.covidWait', params: { d: toIso(from) } })
      return res(due ? 'DUE' : 'NOT_DUE', from)
    }

    case 'herpes_zoster': {
      if (age < 65) {
        return p.chronic
          ? stop('r.zRisk', 'UNKNOWN', cite('zoster.age'), pointer('D01', 24))
          : stop('r.nogrp', 'NOT_DUE', cite('zoster.age'))
      }
      cites('zoster.age', 'zoster.schedule')
      if (doses >= 2) return stop('r.z2', 'NOT_DUE')
      if (doses === 1) {
        if (!last) return stop('r.nodate', 'UNKNOWN')
        const from = addMonths(last, 2)
        const due = from <= now
        calc.push(
          { key: 'k.age', params: { a: age } },
          { key: 'k.zoster', params: { l: toIso(last), d1: toIso(from) } },
          verdict(due),
        )
        reasons.push({ key: 'r.z1', params: { d1: toIso(from) } })
        return res(due ? 'DUE' : 'NOT_DUE', from)
      }
      return stop('r.z0', 'DUE')
    }

    case 'pneumococcal':
      if (age < 65) {
        return p.chronic
          ? stop('r.pRisk', 'UNKNOWN', cite('pneumo.under65'), pointer('D01', 26))
          : stop('r.nogrp', 'NOT_DUE', cite('pneumo.under65'))
      }
      cites('pneumo.age')
      // Whether a further dose is needed depends on which vaccine was given before (PCV13, PCV15, PPV23 ...).
      return doses >= 1 ? stop('r.pPrev', 'UNKNOWN', cite('pneumo.previous')) : stop('r.p0', 'DUE', cite('pneumo.none'))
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
    k === 'r.norule' || k === 'r.covidRisk' || k === 'r.pRisk' || k === 'r.zRisk'
      ? 'norule'
      : k === 'r.nogrp'
        ? 'notapp'
        : ['r.fcatch', 'r.fstart', 'r.z0', 'r.z1', 'r.p0'].includes(k)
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

// ---------------------------------------------------------------- whole-person assessment

/** One documented dose from the booklet or entered by hand. */
export type HistoryEntry = { id: number; v: Vaccine; d: string; n: number | null }

export type Group = 'today' | 'doctor' | 'missing' | 'done'

export type Coverage = { key: string; source?: SourceRef }

/**
 * Basic insurance (OKP) coverage. Only what a source states explicitly is answered;
 * everything else points to the reference document (KLV Art. 12a).
 */
export function coverage(v: Vaccine, p: Person): Coverage {
  if (v === 'rsv' && !p.pregnant) {
    return {
      key: 'cov.rsvNotCovered',
      source: cite('rsv.notCovered'),
    }
  }
  return { key: 'cov.check' }
}

export type Assessment = {
  v: Vaccine
  coverage: Coverage
  label: BookletLabel
  group: Group
  reasons: Msg[]
  calc: Msg[]
  /** Passages behind the answer, plus "where to check" pointers. */
  sources: SourceRef[]
  next?: string
  pharmacy: PharmacyDecision
  /** Is the vaccine something to act on now (due, booster, catch-up)? */
  actionable: boolean
  doses: number
  last?: string
}

export const GROUP_ORDER: Group[] = ['today', 'doctor', 'missing', 'done']

/**
 * Assess all vaccines for one person from the shared history list.
 * A vaccine without any entry counts as "information missing" (never guessed), unless the answer does not depend
 * on the history or the pharmacist confirmed that it was never given (`none`).
 */
export function assessAll(
  p: Person,
  entries: HistoryEntry[],
  none: readonly Vaccine[],
  noRecord: boolean,
  today = REFERENCE_DATE,
): Assessment[] {
  return VACCINES.map((v): Assessment => {
    const rows = entries.filter(e => e.v === v && e.d).sort((a, b) => (a.d < b.d ? 1 : -1))
    const doses = rows.length ? Math.max(rows.length, ...rows.map(r => r.n ?? 1)) : 0
    const last = rows[0]?.d
    const history: History = { unknown: noRecord, last: last ?? '', doses }
    const result = evaluate(v, p, history, today)
    const ph = pharmacy(v, p, history)
    let label = bookletLabel(v, result)
    let reasons = result.reasons

    if (!rows.length && !noRecord && !none.includes(v)) {
      const independent = ['r.nogrp', 'r.norule', 'r.young', 'r.preg', 'r.imm', 'r.covidRisk', 'r.pRisk', 'r.zRisk', 'r.tbeTicino'].includes(
        reasons[0]?.key ?? '',
      )
      if (!independent) {
        if (v === 'influenza' || v === 'covid19') {
          reasons = [...reasons, { key: 'r.noSeasonEntry' }]
        } else {
          label = 'missing'
          reasons = [{ key: 'r.noEntry' }]
        }
      }
    }

    const actionable = label === 'booster' || label === 'seasonal' || label === 'catchup'
    // Missing information wins: without the history the "doctor" result would be a guess.
    const group: Group =
      label === 'missing' || label === 'norule'
        ? 'missing'
        : label === 'DOCTOR' || result.status === 'DOCTOR' || (actionable && ph.ok === false)
          ? 'doctor'
          : actionable
            ? 'today'
            : 'done'
    return {
      v,
      coverage: coverage(v, p),
      label,
      group,
      reasons,
      calc: result.calc,
      sources: result.sources,
      next: result.next,
      pharmacy: ph,
      actionable,
      doses,
      last,
    }
  })
}

/** Hard stops that apply to every vaccine, shown as one banner. */
export function hardStops(p: Person, noRecord: boolean): Msg[] {
  const out: Msg[] = []
  if ((p.age ?? 0) < 16) out.push({ key: 'r.young' })
  if (noRecord) out.push({ key: 'r.hist' })
  if (p.pregnant) out.push({ key: 'r.preg' })
  if (p.immunodeficient) out.push({ key: 'r.imm' })
  return out
}

// ---------------------------------------------------------------- open questions (yes / no / not asked yet)

export const RISK_FLAGS = ['pregnant', 'immunodeficient', 'chronic'] as const
export type RiskFlag = (typeof RISK_FLAGS)[number]

const signature = (a: Assessment) => [a.label, a.group, a.next, a.pharmacy.ok].join('|')

/**
 * Assess with risk checks that may not have been asked yet. Every combination of the open answers is evaluated;
 * a vaccine whose result is the same either way gets that result, otherwise it shows the open questions that
 * would change it. Nothing is assumed. Also returns the questions that matter for at least one vaccine.
 */
export function assessWithOpenQuestions(
  p: Person,
  open: readonly RiskFlag[],
  entries: HistoryEntry[],
  none: readonly Vaccine[],
  noRecord: boolean,
): { results: Assessment[]; questions: RiskFlag[] } {
  // Combination 0 answers every open question with "no".
  const combos = Array.from({ length: 2 ** open.length }, (_, n) =>
    Object.fromEntries(open.map((f, i) => [f, ((n >> i) & 1) === 1])),
  )
  const runs = combos.map(c => assessAll({ ...p, ...c }, entries, none, noRecord))
  const asked = new Set<RiskFlag>()

  const results = VACCINES.map((_, i) => {
    const sigs = runs.map(r => signature(r[i]))
    if (sigs.every(x => x === sigs[0])) return runs[0][i]
    // A question matters if flipping only that answer changes the result for some combination.
    const matters = open.filter((_f, bit) => sigs.some((x, n) => x !== sigs[n ^ (1 << bit)]))
    matters.forEach(f => asked.add(f))
    const base = runs[0][i]
    return {
      ...base,
      label: 'missing' as const,
      group: 'missing' as const,
      actionable: false,
      next: undefined,
      calc: [],
      reasons: matters.map(f => ({ key: 'r.ask', params: { q: `k.q_${f}` } })),
    }
  })
  return { results, questions: RISK_FLAGS.filter(f => asked.has(f)) }
}
