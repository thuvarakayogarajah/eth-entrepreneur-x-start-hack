import { useEffect } from 'react'
import { BookOpenIcon, CircleAlertIcon, PlusIcon, XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { BookletEntries } from '@/components/BookletEntries'
import { BookletUpload } from '@/components/BookletUpload'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { REFERENCE_DATE, VACCINES, type HistoryEntry, type Vaccine } from '@/lib/rules'
import { EMPTY_REVIEW, type CounterDose } from '@/lib/bookletApi'
import { ageOn, newEntryId, type PatientState } from '@/lib/patient'

export function HistoryCard({ value, onChange, focusId }: {
  value: PatientState
  onChange: (patch: Partial<PatientState>) => void
  /** Entry to focus after it was added (from here or from a result row). */
  focusId: number | null
}) {
  const { t } = useTranslation()
  const { entries, photos, booklet, review } = value

  useEffect(() => {
    if (focusId === null) return
    const el = document.getElementById(`entry-date-${focusId}`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el?.focus()
  }, [focusId])

  const setEntry = (id: number, patch: Partial<HistoryEntry>) =>
    onChange({ entries: entries.map(e => (e.id === id ? { ...e, ...patch } : e)) })

  function addEntry(v: Vaccine = 'dtp_booster') {
    const id = newEntryId()
    onChange({ entries: [...entries, { id, v, d: '', n: null }] })
    return id
  }

  /** The reviewed booklet replaces the doses taken from it before; doses typed at the counter stay. */
  const fromBooklet = (doses: CounterDose[]) => [
    ...entries.filter(e => !e.src),
    ...doses.map(d => ({ id: newEntryId(), v: d.vaccine as Vaccine, d: d.date, n: Number(d.doseNumber) || null, src: d.entryId })),
  ]

  return (
    <Card>
      <CardContent>
        <h2 className="text-lg font-bold">{t('history.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('history.hint')}</p>

        {/* Booklet pages: read automatically, and shown so the pharmacist can check or type the doses. */}
        <div className="mt-4">
          <BookletUpload
            photos={photos}
            onPhotos={p => onChange({ photos: p })}
            result={booklet}
            // A new reading (or changed pages) starts a new review; doses from the old one no longer count.
            onResult={r => onChange({ booklet: r, review: EMPTY_REVIEW, entries: entries.filter(e => !e.src), birthdate: null })}
          >
            {booklet && (
              <BookletEntries
                result={booklet}
                review={review}
                onReview={r => onChange({ review: r })}
                onApply={(doses, birthdate) =>
                  onChange({
                    entries: fromBooklet(doses),
                    birthdate,
                    // An empty age is filled from the booklet; an entered one is never overwritten.
                    ...(value.age === '' && birthdate ? { age: String(ageOn(birthdate)) } : {}),
                  })
                }
              />
            )}
          </BookletUpload>
        </div>

        <div className="mt-4">
          {entries.length === 0 ? (
            <p className="rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">{t('history.empty')}</p>
          ) : (
            <>
              <ul className="space-y-2">
                {entries.map(e => {
                  const future = !!e.d && e.d > REFERENCE_DATE
                  return (
                    <li key={e.id}>
                      <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_2.5rem] gap-2 rounded-lg border p-2">
                        <Select value={e.v} onValueChange={v => setEntry(e.id, { v: v as Vaccine })}>
                          <SelectTrigger aria-label={t('history.vaccine')} className="col-span-2 w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {VACCINES.map(v => (
                              <SelectItem key={v} value={v}>
                                {t(`vaccine.${v}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`${t('history.remove')}: ${t(`vaccine.${e.v}`)}`}
                          onClick={() => onChange({ entries: entries.filter(x => x.id !== e.id) })}
                        >
                          <XIcon aria-hidden />
                        </Button>
                        <Input
                          id={`entry-date-${e.id}`}
                          type="date"
                          max={REFERENCE_DATE}
                          aria-label={t('history.date')}
                          aria-invalid={future}
                          aria-describedby={future ? `entry-error-${e.id}` : undefined}
                          value={e.d}
                          onChange={ev => setEntry(e.id, { d: ev.target.value })}
                        />
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={10}
                          aria-label={t('history.dose')}
                          placeholder={t('history.doseShort')}
                          value={e.n ?? ''}
                          onChange={ev => setEntry(e.id, { n: ev.target.value === '' ? null : Number(ev.target.value) })}
                        />
                      </div>
                      {e.src && (
                        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                          <BookOpenIcon aria-hidden className="size-4 shrink-0" />
                          {t('history.fromBooklet')}
                        </p>
                      )}
                      {future && (
                        <p id={`entry-error-${e.id}`} className="mt-1 flex items-center gap-1.5 text-sm font-bold text-destructive">
                          <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
                          {t('err.date')}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          <Button variant="outline" className="mt-3 w-full" onClick={() => {
            const id = addEntry()
            requestAnimationFrame(() => document.getElementById(`entry-date-${id}`)?.focus())
          }}>
            <PlusIcon aria-hidden />
            {t('history.add')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
