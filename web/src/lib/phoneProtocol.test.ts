import { describe, expect, test } from 'vitest'

import { CHUNK_CHARS, Reassembler, encodeMessage, parsePhoneMessage, phoneUrl, readPairFragment, type PhoneMessage } from './phoneProtocol'

const page = (n: number, crop?: string): PhoneMessage => ({
  type: 'page',
  page: { page: n, page_header: 'Tetanus', birthdate_raw: null, rows: [{ row: 1, date_raw: '12.04.2014', product_raw: 'Boostrix', legibility: 'clear', crop }] },
})

describe('framing over the data channel', () => {
  test('a small message is one frame', () => {
    const frames = encodeMessage({ type: 'done', pages: 2 })
    expect(frames).toHaveLength(1)
    expect(new Reassembler().push(frames[0])).toEqual({ type: 'done', pages: 2 })
  })

  test('a large page (row images) is split into chunks and put back together', () => {
    const big = page(3, 'data:image/jpeg;base64,' + 'A'.repeat(CHUNK_CHARS * 3))
    const frames = encodeMessage(big)
    expect(frames.length).toBeGreaterThan(3)
    expect(frames.every(f => f.length <= CHUNK_CHARS + 200)).toBe(true)
    const r = new Reassembler()
    const got = frames.map(f => r.push(f))
    expect(got.slice(0, -1).every(m => m === null)).toBe(true)
    expect(got.at(-1)).toEqual(big)
  })

  test('garbage is rejected, not thrown', () => {
    const r = new Reassembler()
    expect(r.push('not json')).toBeNull()
    expect(r.push(JSON.stringify({ type: 'nope' }))).toBeNull()
  })
})

describe('message validation', () => {
  test('accepts the documented messages', () => {
    expect(parsePhoneMessage({ type: 'hello', protocol: 'helvaxtia-booklet/1', app: 'X 1.0' })).not.toBeNull()
    expect(parsePhoneMessage({ type: 'progress', pages_scanned: 1, pages_total: 3 })).not.toBeNull()
    expect(parsePhoneMessage(page(1))).not.toBeNull()
    expect(parsePhoneMessage({ type: 'done', pages: 1 })).not.toBeNull()
    expect(parsePhoneMessage({ type: 'cancel' })).not.toBeNull()
  })

  test('rejects malformed pages', () => {
    expect(parsePhoneMessage({ type: 'page', page: { page: 'x', rows: [] } })).toBeNull()
    expect(parsePhoneMessage({ type: 'page', page: { page: 1, rows: 'x' } })).toBeNull()
    expect(parsePhoneMessage({ type: 'page', page: { page: 1, rows: Array.from({ length: 61 }, (_, i) => ({ row: i })) } })).toBeNull()
  })
})

describe('QR link', () => {
  test('room and phone key travel in the fragment, never in the path or query', () => {
    const url = phoneUrl('http://192.168.1.20:8080', 'room1', 'key-2')
    expect(url).toBe('http://192.168.1.20:8080/phone.html#r=room1&k=key-2')
    expect(readPairFragment(new URL(url).hash)).toEqual({ room: 'room1', key: 'key-2' })
    expect(readPairFragment('#r=only')).toBeNull()
  })
})
