// Types and constants for talking to the rules engine (C#, run in this browser as WebAssembly, see engine.ts).
// All decisions are made there; the UI only displays the result codes, translated by react-i18next.
import cantonTable from '@data/cantons.json'
import { runEngine } from './engine'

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

/** "Today" of the data pack; the engine confirms it in every response. Used to limit date inputs. */
export const REFERENCE_DATE = '2026-12-05'

/**
 * Questions the engine may ask. The first three are shown on the patient card; dtpPrimary and autoimmune (only in
 * cantons that exclude it: ZH, AR, SG) appear once the engine asks them.
 */
export const RISK_FLAGS = ['pregnant', 'immunodeficient', 'chronic', 'dtpPrimary', 'autoimmune'] as const
export type RiskFlag = (typeof RISK_FLAGS)[number]
export const PERSON_CHECKS = ['pregnant', 'immunodeficient', 'chronic'] as const satisfies readonly RiskFlag[]

/** Special situations the pharmacist can tick (R6.1); the engine answers pharmacy or doctor for each. */
export const SITUATIONS = ['tetanusInjury', 'postExposure', 'live', 'mpox'] as const
export type Situation = (typeof SITUATIONS)[number]

/** `ok`: true = the pharmacy may act, false = a doctor is needed, null = an open question decides. */
export type SituationResult = { id: Situation; ok: boolean | null; reasons: Msg[]; sources: SourceRef[]; canton: CantonSource[] }

export type Status = 'DUE' | 'NOT_DUE' | 'DOCTOR' | 'UNKNOWN'
export type BookletLabel = 'uptodate' | 'booster' | 'seasonal' | 'catchup' | 'missing' | 'norule' | 'notapp' | 'DOCTOR'
export type Group = 'today' | 'doctor' | 'missing' | 'done'
export const GROUP_ORDER: Group[] = ['today', 'doctor', 'missing', 'done']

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

/** Canton codes and names for the picker (names only; permissions come from the engine). */
export const CANTONS = (cantonTable.cantons as { code: string; name: string }[]).map(c => ({ code: c.code, name: c.name }))

/** A translatable message: i18n key plus parameters. ISO dates (yyyy-mm-dd) are formatted by the UI. */
export type Msg = { key: string; params?: Record<string, string | number> }

export type SourceRef = { doc: string; title: string; version: string; url: string | null; page: number; passage?: string }

export type CantonSource = {
  title: string
  url: string
  date: string
  note: string | null
  generalConditions: string
  pharmaSuisse: string
  differs: boolean
}

export type Assessment = {
  v: Vaccine
  coverage: { key: string; source?: SourceRef }
  label: BookletLabel
  group: Group
  reasons: Msg[]
  calc: Msg[]
  sources: SourceRef[]
  /** Earliest date of the next dose; `latest` closes the window where the source gives one. */
  next: string | null
  latest: string | null
  pharmacy: { ok: boolean | null; msgs: Msg[]; sources: CantonSource[] }
  actionable: boolean
  doses: number
  last: string | null
}

/** One documented dose, as entered at the counter or confirmed from the booklet. */
export type HistoryEntry = {
  id: number
  v: Vaccine
  d: string
  n: number | null
  /** Booklet entry it was taken from (e.g. "p4r5"); absent for doses typed at the counter. */
  src?: string
}

export type AssessRequest = {
  age: number
  canton: string
  pregnant: boolean | null
  immunodeficient: boolean | null
  chronic: boolean | null
  dtpPrimary: boolean | null
  noRecord: boolean
  entries: { vaccine: Vaccine; date: string; dose: number | null }[]
  none: Vaccine[]
  /** From the confirmed booklet; gives the exact age at each dose. Must match `age`. */
  birthdate: string | null
  /** Null until asked; the engine asks only where the canton excludes it. */
  autoimmune: boolean | null
  situations: Situation[]
}

/** General information for the visit with its passages: n.together (2+ vaccines today), n.sideEffects (always). */
export type Note = { key: 'n.together' | 'n.sideEffects'; sources: SourceRef[] }

export type AssessResponse = {
  referenceDate: string
  results: Assessment[]
  questions: RiskFlag[]
  stops: Msg[]
  situations: SituationResult[]
  notes: Note[]
}

/** Assess one person in the browser (no network request). Rejects with the engine's message if the input is invalid. */
export async function assess(request: AssessRequest, signal?: AbortSignal): Promise<AssessResponse> {
  const json = await runEngine(JSON.stringify(request))
  signal?.throwIfAborted()
  return JSON.parse(json) as AssessResponse
}
