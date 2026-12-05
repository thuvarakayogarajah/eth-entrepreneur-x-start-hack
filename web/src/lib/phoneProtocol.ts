// The messages between the mobile app and the web app over the direct WebRTC data channel (docs/phone-handoff.md).
// The phone transcribes the booklet (on the phone) and sends it page by page; the web app analyses it in the browser.

export const PROTOCOL = 'helvaxtia-booklet/1'
/** Frames larger than this are split into chunks (data channels are reliable up to ~16 KB per message everywhere). */
export const CHUNK_CHARS = 16_000
export const MAX_ROWS_PER_PAGE = 60

export type Legibility = 'clear' | 'partial' | 'illegible'

/** One table row as written (snake_case, as the analysis expects it). crop: optional data URL image of the row. */
export type PhoneRow = {
  row: number
  bbox?: number[] | null
  date_raw?: string | null
  product_raw?: string | null
  label?: { brand?: string | null; subtitle?: string | null; lot?: string | null; exp?: string | null } | null
  notes_raw?: string | null
  legibility?: Legibility
  crop?: string | null
}

/** One page. birthdate_raw only on the personal-data page; name and address are never sent. */
export type PhonePage = { page: number; page_header?: string | null; birthdate_raw?: string | null; rows: PhoneRow[] }

/** The whole booklet as the web app hands it to the analysis. */
export type PhoneBooklet = { app: string | null; pages: PhonePage[] }

/** Phone -> web app. */
export type PhoneMessage =
  | { type: 'hello'; protocol: string; app?: string }
  | { type: 'progress'; pages_scanned: number; pages_total?: number | null }
  | { type: 'page'; page: PhonePage }
  | { type: 'done'; pages: number }
  | { type: 'cancel' }

/** Web app -> phone. */
export type HostMessage =
  | { type: 'hello'; protocol: string; code: string }
  | { type: 'ack'; page: number }
  | { type: 'received'; pages: number; entries: number }
  | { type: 'error'; code: 'protocol' | 'invalid' | 'analysis' }

type Chunk = { type: 'chunk'; id: string; index: number; count: number; data: string }

/** One or more text frames for a message. */
export function encodeMessage(msg: PhoneMessage | HostMessage): string[] {
  const json = JSON.stringify(msg)
  if (json.length <= CHUNK_CHARS) return [json]
  const id = Math.random().toString(36).slice(2, 10)
  const count = Math.ceil(json.length / CHUNK_CHARS)
  return Array.from({ length: count }, (_, index) =>
    JSON.stringify({ type: 'chunk', id, index, count, data: json.slice(index * CHUNK_CHARS, (index + 1) * CHUNK_CHARS) } satisfies Chunk),
  )
}

/** Collects frames; returns a complete, valid message or null (more chunks to come, or not a valid message). */
export class Reassembler<T = PhoneMessage> {
  private parts = new Map<string, string[]>()
  private readonly parse: (v: unknown) => T | null
  constructor(parse: (v: unknown) => T | null = parsePhoneMessage as (v: unknown) => T | null) {
    this.parse = parse
  }

  push(frame: string): T | null {
    let value: unknown
    try {
      value = JSON.parse(frame)
    } catch {
      return null
    }
    if (isObject(value) && value.type === 'chunk') {
      const c = value as Chunk
      if (typeof c.id !== 'string' || !Number.isInteger(c.index) || !Number.isInteger(c.count) || c.count > 2_000) return null
      const parts = this.parts.get(c.id) ?? new Array<string>(c.count)
      parts[c.index] = String(c.data)
      this.parts.set(c.id, parts)
      if (parts.filter(p => p !== undefined).length < c.count) return null
      this.parts.delete(c.id)
      return this.push(parts.join(''))
    }
    return this.parse(value)
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isInt = (v: unknown) => Number.isInteger(v)
const optString = (v: unknown) => v === undefined || v === null || typeof v === 'string'

function validRow(r: unknown): boolean {
  if (!isObject(r) || !isInt(r.row)) return false
  return ['date_raw', 'product_raw', 'notes_raw', 'crop'].every(k => optString(r[k]))
    && (r.legibility === undefined || r.legibility === 'clear' || r.legibility === 'partial' || r.legibility === 'illegible')
    && (r.label === undefined || r.label === null || isObject(r.label))
}

/** Shape check of what the phone sends (the analysis in the browser checks contents and limits again). */
export function parsePhoneMessage(v: unknown): PhoneMessage | null {
  if (!isObject(v)) return null
  switch (v.type) {
    case 'hello':
      return typeof v.protocol === 'string' && optString(v.app) ? (v as PhoneMessage) : null
    case 'progress':
      return isInt(v.pages_scanned) ? (v as PhoneMessage) : null
    case 'page': {
      const p = v.page
      if (!isObject(p) || !isInt(p.page) || !Array.isArray(p.rows) || p.rows.length > MAX_ROWS_PER_PAGE) return null
      if (!optString(p.page_header) || !optString(p.birthdate_raw) || !p.rows.every(validRow)) return null
      return v as PhoneMessage
    }
    case 'done':
      return isInt(v.pages) ? (v as PhoneMessage) : null
    case 'cancel':
      return { type: 'cancel' }
    default:
      return null
  }
}

export function parseHostMessage(v: unknown): HostMessage | null {
  if (!isObject(v)) return null
  return ['hello', 'ack', 'received', 'error'].includes(String(v.type)) ? (v as HostMessage) : null
}

/** What goes into the QR code. Room and key are in the fragment, so they never reach a server log. */
export const phoneUrl = (base: string, room: string, key: string) => `${base.replace(/\/$/, '')}/phone.html#r=${room}&k=${key}`

export function readPairFragment(hash: string): { room: string; key: string } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  const room = p.get('r')
  const key = p.get('k')
  return room && key ? { room, key } : null
}
