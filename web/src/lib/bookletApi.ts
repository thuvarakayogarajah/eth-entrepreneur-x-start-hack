import type { components } from '@/api/schema'
import type { BookletPhoto } from '@/lib/bookletFiles'

export type BookletResult = components['schemas']['BookletResult']
export type BookletStatus = components['schemas']['BookletStatus']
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

/** Problem titles the backend sends (BookletEndpoints.cs); anything else is shown as a generic error. */
export const READ_ERRORS = [
  'no_photos',
  'too_many_photos',
  'photo_size',
  'not_an_image',
  'unsupported_format',
  'reader_unavailable',
] as const
export type ReadError = (typeof READ_ERRORS)[number] | 'network' | 'unknown'

export class BookletReadError extends Error {
  readonly code: ReadError
  constructor(code: ReadError) {
    super(code)
    this.code = code
  }
}

/** Is the local reading model (Ollama on this device) ready? Null when the backend itself cannot be reached. */
export async function bookletStatus(signal?: AbortSignal): Promise<BookletStatus | null> {
  try {
    const res = await fetch('/api/booklet/status', { signal })
    return res.ok ? ((await res.json()) as BookletStatus) : null
  } catch {
    return null
  }
}

/** Sends the pages, in order, to the local backend. Nothing is stored there. */
export async function readBooklet(photos: BookletPhoto[], signal?: AbortSignal): Promise<BookletResult> {
  const form = new FormData()
  photos.forEach(p => form.append('photos', p.blob, p.name))
  let res: Response
  try {
    res = await fetch('/api/booklet/read', { method: 'POST', body: form, signal })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new BookletReadError('network')
  }
  if (res.ok) return (await res.json()) as BookletResult
  if (res.status === 413) throw new BookletReadError('photo_size')
  const title = await res
    .json()
    .then((p: { title?: string }) => p.title)
    .catch(() => undefined)
  throw new BookletReadError(READ_ERRORS.find(c => c === title) ?? 'unknown')
}

/** Confirmed entries in, clean history and doses per core vaccine out. Fixed checks on the local backend, nothing stored. */
export async function confirmBooklet(request: ConfirmRequest, signal?: AbortSignal): Promise<ConfirmResult> {
  const res = await fetch('/api/booklet/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
  if (!res.ok) throw new Error(`confirm ${res.status}`)
  return (await res.json()) as ConfirmResult
}

let products: Promise<ProductChoice[]> | null = null

/** The vaccines of the product table, one per antigen set (for "Change vaccine"). Loaded once. */
export function bookletProducts(): Promise<ProductChoice[]> {
  products ??= fetch('/api/booklet/products')
    .then(r => (r.ok ? (r.json() as Promise<ProductChoice[]>) : Promise.reject(new Error(`products ${r.status}`))))
    .catch(e => {
      products = null // try again next time
      throw e
    })
  return products
}
