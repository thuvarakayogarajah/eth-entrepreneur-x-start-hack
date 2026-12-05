// Exact passages from the official documents in the data pack, keyed by rule.
// Each passage was checked to appear verbatim on the cited page of data/text/<doc>.md (whitespace-normalised).
// Drafted from the PDFs, not yet reviewed by a pharmacist.
import sourceTable from '@data/sources.json'

export type SourceRef = {
  doc: string
  title: string
  version: string
  url: string | null
  page: number
  /** Exact quote; absent for a "where to check" pointer. */
  passage?: string
}

const PASSAGES = {
  'national.minAge': ['D03', 3, "Für die Kostenübernahme gilt das Mindestalter der Versicherten von 16 Jahren."],
  'national.immuno': ['D03', 3, "Versicherte mit Immunschwäche (z.B. angeborene Immundefekte oder bei Krankheiten wie Leukämie, Lymphom, oder HIV oder bei immunsuppressiven Therapien wie Chemotherapie). Hier muss unter anderem der optimale Impfzeitpunkt ärztlich festgelegt werden."],
  'national.noRecord': ['D03', 3, "Versicherte mit unbekanntem Impfstatus: wenn kein Impfausweis oder sonstige Dokumentation vorliegt, benötigt es eine medizinische Abklärung, eventuell Laboranalysen sowie deren Interpretation."],
  'national.pregnancy': ['D03', 4, "Schwangerschaft: Schwangere sind in der Schweiz engmaschig ärztlich betreut. Im Hinblick auf die Kohärenz der Versorgung sollen Impfungen bei Schwangeren ärztlich angeordnet werden."],
  'influenza.age': ['D01', 15, "Die jährliche Impfung gegen saisonale Influenza wird Personen im Alter von ≥ 65 Jahre als ergänzende Impfung primär für den individuellen Schutz empfohlen."],
  'influenza.risk': ['D01', 24, "Die saisonale Grippeimpfung wird empfohlen für Personen mit erhöhtem Komplikationsrisiko und / oder erhöhtem Übertragungsrisiko im Vergleich zu Allgemeinbevölkerung"],
  'influenza.repeat': ['D01', 25, "Impfung jährlich wiederholen, vorzugsweise zwischen Mitte Oktober und dem Beginn der Grippewelle."],
  'covid19.age': ['D01', 16, "Die Impfung gegen Covid-19 wird jährlich im Herbst / Winter (idealerweise zwischen Mitte Oktober und Dezember) für alle Personen ab 65 Jahren als ergänzende Impfung empfohlen"],
  'covid19.interval': ['D01', 16, "Die Impfung umfasst eine Dosis und erfolgt frühestens sechs Monate nach der letzten Impfung gegen Covid-19 oder bestätigten Infektion mit SARS-CoV-2."],
  'dtp.boosters': ['D01', 14, "Weitere Auffrischimpfungen gegen Diphtherie und Tetanus sollen im Alter von 45 und 65 Jahren erfolgen"],
  'dtp.interval': ['D01', 14, "wurde eine dT-Impfdosis im Alter von 16– 24 Jahren verabreicht, so wird die nächste Auffrischimpfung 10 Jahre später empfohlen respektive 20 Jahre später, wenn die Impfung im Alter von 25– 64 Jahre erfolgte."],
  'dtp.senior': ['D01', 15, "Für ≥ 65-Jährige mit vollständiger Grundimmunisierung gegen Diphtherie und Tetanus (mindestens 3 Impfdosen) wird eine Auffrischimpfung im Alter von 65 Jahren und anschliessend je eine Impfdosis alle 10 Jahre empfohlen"],
  'dtp.age25': ['D01', 14, "Für Personen im Alter von 16 – 64 Jahren mit vollständiger Grundimmunisierung wird eine Auffrischimpfung gegen Diphtherie, Tetanus und Pertussis im Alter von 25 Jahren mit einem dTpa -Kombinationsimpfstoff empfohlen"],
  'dtp.noCatchUp': ['D01', 19, "Das Nachholen von in der Vergangenheit nicht erfolgten Auffrischimpfungen ist nicht erforderlich."],
  'tbe.area': ['D01', 22, "Die ganze Schweiz, mit Ausnahme des Kantons Tessin, gilt als FSME-Risikogebiet"],
  'tbe.recommended': ['D01', 22, "Die Impfung wird allen Erwachsenen und Kindern im Allgemeinen neu bereits ab 3 Jahren empfohlen (vor 2024 ab 6 Jahren), die in einem Risikogebiet wohnen oder sich dort zeitweise aufhalten"],
  'tbe.schedule': ['D01', 22, "3 Dosen zu den Zeitpunkten 0, 1 und 6 – 12 Monate"],
  'tbe.booster': ['D01', 22, "Eine Auffrischimpfung wird alle 10 Jahre empfohlen."],
  'zoster.age': ['D01', 15, "Immunkompetente Personen ab dem Alter von 65 Jahren profitieren von der Impfung gegen Herpes Zoster"],
  'zoster.schedule': ['D01', 15, "zu den Zeitpunkten 0 und 2 Monate."],
  'pneumo.age': ['D01', 15, "Seit 2024 wird allen Personen im Alter von ≥ 65 Jahre eine einmalige Impfdosis mit einem zugelassenen und vergüteten konjugierten Pneumokokken-Impfstoff (PCV) als ergänzende Impfung empfohlen"],
  'pneumo.none': ['D01', 16, "Bisher keine PCV-Impfdosis erhalten: 1 Dosis mit PCV20 oder PCV21"],
  'pneumo.previous': ['D01', 16, "Bisher nur mit PCV13 geimpft: 1 Dosis mit PCV21 oder PCV20, wenn die PCV13-Impfdosis ≥ 1 Jahr zurückliegt."],
  'pneumo.under65': ['D01', 19, "Ab dem 5. Geburtstag bis 64 Jahre ist eine Pneumokokkenimpfung bei Personen ohne Risikofaktoren nicht indiziert."],
  'rsv.notCovered': ['D05', 11, "Per 2026 und bis auf weiteres nicht vergütet sind die RSV-Impfungen für nicht-schwangere Personen."],
} as const satisfies Record<string, readonly [string, number, string]>

export type PassageKey = keyof typeof PASSAGES

type Meta = { id: string; title: string; version: string; url: string | null }

function meta(doc: string): Meta {
  return (sourceTable.sources as Meta[]).find(x => x.id === doc)!
}

export function cite(key: PassageKey): SourceRef {
  const [doc, page, passage] = PASSAGES[key]
  const m = meta(doc)
  return { doc, title: m.title, version: m.version, url: m.url, page, passage }
}

/** Where the pharmacist can look it up when the rules do not answer the question. */
export function pointer(doc: string, page: number): SourceRef {
  const m = meta(doc)
  return { doc, title: m.title, version: m.version, url: m.url, page }
}
