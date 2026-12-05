import type { PhonePage, PhoneRow } from '@/lib/phoneProtocol'

// A fictional booklet as a phone app would transcribe it: some clear rows, some that need the pharmacist
// (a two-digit year, a smudged date, an unknown product, an illegible row). For testing the hand-off only.

type Row = Omit<PhoneRow, 'row' | 'crop'>

const PAGES: { header: string | null; birthdate?: string; rows: Row[] }[] = [
  { header: null, birthdate: '14.03.1956', rows: [] },
  {
    header: 'Diphtherie / Tetanus / Pertussis',
    rows: [
      { date_raw: '2.5.2003', product_raw: 'Td-pur', legibility: 'clear' },
      { date_raw: '12.04.2014', product_raw: null, label: { brand: 'Boostrix', subtitle: 'dTpa', lot: 'AC52B123', exp: '03/2016' }, legibility: 'clear' },
    ],
  },
  {
    header: 'FSME / TBE',
    rows: [
      { date_raw: '12.4.99', product_raw: 'Encepur', legibility: 'clear' },
      { date_raw: '?.06.1999', product_raw: 'Encepur', legibility: 'partial' },
      { date_raw: '19/1.16', product_raw: 'FSME-Immun', notes_raw: 'Booster', legibility: 'partial' },
    ],
  },
  {
    header: 'Andere Impfungen',
    rows: [
      { date_raw: '20.10.2025', product_raw: 'Influvac Tetra', legibility: 'clear' },
      { date_raw: '3.11.2021', product_raw: 'Spikevax', legibility: 'clear' },
      { date_raw: '15.5.2018', product_raw: 'Dukor..', legibility: 'partial' },
      { date_raw: null, product_raw: null, notes_raw: '???', legibility: 'illegible' },
    ],
  },
]

/** A small picture of the row, as the app could crop it from the photo (here drawn, to test optional row images). */
function drawRow(r: Row): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = 520
  canvas.height = 72
  const g = canvas.getContext('2d')
  if (!g) return null
  g.fillStyle = '#f4ecd8'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.strokeStyle = '#9b8f78'
  g.beginPath()
  g.moveTo(180, 0)
  g.lineTo(180, 72)
  g.stroke()
  g.fillStyle = '#23356e'
  g.font = 'italic 28px "Segoe Script", "Bradley Hand", cursive'
  g.fillText(r.date_raw ?? '', 12, 46)
  const product = r.label?.brand ?? r.product_raw ?? r.notes_raw ?? ''
  if (r.label) {
    g.fillStyle = '#ffffff'
    g.fillRect(196, 10, 220, 52)
    g.fillStyle = '#222'
    g.font = 'bold 20px sans-serif'
    g.fillText(product, 206, 34)
    g.font = '13px sans-serif'
    g.fillText(`Lot ${r.label.lot ?? ''}  EXP ${r.label.exp ?? ''}`, 206, 54)
  } else {
    g.fillText(product, 196, 46)
  }
  return canvas.toDataURL('image/jpeg', 0.7)
}

export function samplePages(withImages: boolean): PhonePage[] {
  return PAGES.map((p, i) => ({
    page: i + 1,
    page_header: p.header,
    birthdate_raw: p.birthdate ?? null,
    rows: p.rows.map((r, j) => ({ ...r, row: j + 1, crop: withImages ? drawRow(r) : null })),
  }))
}
