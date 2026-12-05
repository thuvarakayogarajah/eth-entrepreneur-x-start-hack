import type { components } from '@/api/booklet'
import { loadEngine } from '@/lib/engine'
import type { PhoneBooklet } from '@/lib/phoneProtocol'

// The booklet is transcribed on the phone and arrives over the direct connection (lib/pairing.ts). Everything after
// that runs here in the browser, in the same WebAssembly module as the rules engine: nothing goes to a server.

export type BookletResult = components['schemas']['BookletResult']
export type BookletEntry = BookletResult['entries'][number]
export type DatePrecision = components['schemas']['DatePrecision']
export type ProductChoice = components['schemas']['ProductSuggestion']
export type ConfirmRequest = components['schemas']['ConfirmRequest']
export type ConfirmResult = components['schemas']['ConfirmResult']
export type ConfirmProblem = components['schemas']['ConfirmProblem']
export type CounterDose = components['schemas']['CounterDose']

/** The pharmacist's decision on one entry. Entries without a decision count as read. */
export type EntryDecision = {
  /** False: left out (not a vaccination, or not to be counted). */
  include: boolean
  date: string | null
  precision: DatePrecision | null
  antigens: string[]
  product: string | null
  /** True when the pharmacist changed date or vaccine (or took a suggestion), false when only confirmed. */
  changed: boolean
}

/** The review of one reading. `applied` is null until the history was taken over into the assessment. */
export type BookletReview = {
  decisions: Record<string, EntryDecision>
  /** The birth date as the pharmacist confirmed or corrected it; undefined while not checked (null: not known). */
  birthdate?: string | null
  /** The pharmacist chose to go on without the pages that were not read (R9.5, R7.5). */
  pagesAccepted?: boolean
  applied: { doses: number; problems: ConfirmProblem[] } | null
}

export const EMPTY_REVIEW: BookletReview = { decisions: {}, applied: null }

/** The phone's transcription -> entries with dates, vaccines, flags and what needs review (fixed logic, in the browser). */
export async function analyzeBooklet(booklet: PhoneBooklet): Promise<BookletResult> {
  const engine = await loadEngine()
  return JSON.parse(engine.AnalyzeBooklet(JSON.stringify(booklet))) as BookletResult
}

/** Confirmed entries in, clean history and doses per core vaccine out. Fixed checks, in the browser, nothing stored. */
export async function confirmBooklet(request: ConfirmRequest): Promise<ConfirmResult> {
  const engine = await loadEngine()
  return JSON.parse(engine.ConfirmBooklet(JSON.stringify(request))) as ConfirmResult
}

let products: Promise<ProductChoice[]> | null = null

/** The vaccines of the product table, one per antigen set (for "Change vaccine"). Loaded once. */
export function bookletProducts(): Promise<ProductChoice[]> {
  products ??= loadEngine()
    .then(e => JSON.parse(e.BookletProducts()) as ProductChoice[])
    .catch(e => {
      products = null // try again next time
      throw e
    })
  return products
}
