import type { components } from '@/api/schema'
import type { BookletPhoto } from '@/lib/bookletFiles'

export type BookletResult = components['schemas']['BookletResult']
export type BookletStatus = components['schemas']['BookletStatus']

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
