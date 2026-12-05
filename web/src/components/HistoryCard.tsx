import { useEffect } from 'react'
import { BanIcon, BookOpenIcon, CircleAlertIcon, CircleHelpIcon, MinusIcon, PlusIcon, SyringeIcon, Undo2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { BookletEntries } from '@/components/BookletEntries'
import { BookletUpload } from '@/components/BookletUpload'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { EMPTY_REVIEW } from '@/lib/bookletApi'
import { EMPTY_RECORD, fromBooklet, MAX_DOSES, needsFirstDate, stepCount, VACCINATED, withoutBooklet, type VaccineHistory } from '@/lib/history'
import { historyRows } from '@/lib/historyRows'
import { REFERENCE_DATE, type Vaccine } from '@/lib/rules'
import { ageOn, type PatientState } from '@/lib/patient'
import { useSound } from '@/lib/useSound'
import { cn } from '@/lib/utils'

export function HistoryCard({ value, onChange, focus, missing }: {
  value: PatientState
  onChange: (patch: Partial<PatientState>) => void
  /** Vaccine whose last-dose date to focus (from "add dose" on a result card). */
  focus: { v: Vaccine; k: number } | null
  /** Vaccines whose recommendation says "information missing": the rows to fill in. */
  missing: readonly Vaccine[]
}) {
  const { t } = useTranslation()
  const { history, photos, booklet, review } = value
  const { play } = useSound()

  useEffect(() => {
    if (!focus) return
    const el = document.getElementById(`last-${focus.v}`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el?.focus()
  }, [focus])

  const setRecord = (v: Vaccine, rec: VaccineHistory | null) => {
    const next = { ...history }
    if (rec) next[v] = rec
    else delete next[v]
    onChange({ history: next })
  }

  return (
    <Card>
      <CardContent>
        <h2 className="text-lg font-bold">{t('history.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('history.hint')}</p>

        {/* Booklet pages: read automatically, and shown so the pharmacist can check or type the doses. */}
        <div className="mt-4">
          <BookletUpload
            photos={photos}
            onPhotos={p => {
              if (p.length > photos.length) play('attach')
              onChange({ photos: p })
            }}
            result={booklet}
            // A new reading (or changed pages) starts a new review; doses from the old one no longer count.
            onResult={r => onChange({ booklet: r, review: EMPTY_REVIEW, history: withoutBooklet(history), birthdate: null })}
          >
            {booklet && (
              <BookletEntries
                result={booklet}
                review={review}
                onReview={r => onChange({ review: r })}
                onApply={(doses, birthdate) =>
                  onChange({
                    history: fromBooklet(history, doses),
                    birthdate,
                    // An empty age is filled from the booklet; an entered one is never overwritten.
                    ...(value.age === '' && birthdate ? { age: String(ageOn(birthdate)) } : {}),
                  })
                }
              />
            )}
          </BookletUpload>
        </div>

        {/* One block per vaccine: vaccinated or not; if vaccinated, only the last dose and how many doses
            (the engine needs nothing else, except the first TBE dose when there are exactly two). */}
        {/* Or type it in: the same history, without a photo. */}
        <div className="mt-6 flex items-center gap-3 text-sm font-bold text-muted-foreground">
          <span aria-hidden className="h-px flex-1 bg-border" />
          {t('history.orManual')}
          <span aria-hidden className="h-px flex-1 bg-border" />
        </div>

        <ul className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {historyRows(history, missing).map(({ v, rec, none, vaccinated, needed }) => {
            const name = t(`vaccine.${v}`)
            const future = (d: string) => !!d && d > REFERENCE_DATE
            const set = (patch: Partial<VaccineHistory>) => setRecord(v, { ...rec, ...patch })
            // Nothing chosen yet: ask "vaccinated or not" first; the date and dose count only follow "vaccinated".
            const count = rec.count ?? 1
            return (
              <li key={v} className={cn('rounded-lg border p-3', needed && 'border-l-4 border-l-status-unk bg-status-unk-bg/40')}>
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">{name}</span>
                    {rec.src === 'booklet' && (
                      <span className="flex items-center gap-1 text-sm text-muted-foreground">
                        <BookOpenIcon aria-hidden className="size-4" />
                        {t('history.fromBooklet')}
                      </span>
                    )}
                    {needed && (
                      <span className="flex items-center gap-1 text-sm font-bold text-status-unk">
                        <CircleHelpIcon aria-hidden className="size-4" />
                        {t('label.missing')}
                      </span>
                    )}
                  </span>
                  {(vaccinated || none) && (
                    <Button variant="ghost" size="sm" className="shrink-0" aria-label={`${t('app.undo')}: ${name}`} onClick={() => setRecord(v, null)}>
                      <Undo2Icon aria-hidden />
                      {t('app.undo')}
                    </Button>
                  )}
                </div>

                {none ? (
                  <p className="mt-2 flex items-center gap-2 text-sm font-bold">
                    <BanIcon aria-hidden className="size-4 text-muted-foreground" />
                    {t('history.noneConfirmed')}
                  </p>
                ) : !vaccinated ? (
                  <div role="group" aria-label={name} className="mt-2 grid grid-cols-2 gap-2">
                    <Button variant="outline" onClick={() => setRecord(v, { ...EMPTY_RECORD, count: 0 })}>
                      <BanIcon aria-hidden />
                      {t('history.notVaccinated')}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setRecord(v, { ...VACCINATED })
                        requestAnimationFrame(() => document.getElementById(`last-${v}`)?.focus())
                      }}
                    >
                      <SyringeIcon aria-hidden />
                      {t('history.vaccinated')}
                    </Button>
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
                    <label htmlFor={`last-${v}`} className="text-xs font-bold text-muted-foreground">{t('history.lastDose')}</label>
                    <label htmlFor={`count-${v}`} className="text-xs font-bold text-muted-foreground">{t('history.count')}</label>
                    <Input
                      id={`last-${v}`}
                      type="date"
                      max={REFERENCE_DATE}
                      aria-invalid={future(rec.last)}
                      value={rec.last}
                      onChange={ev => set({ last: ev.target.value })}
                    />
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={`${t('history.count')} −1`}
                        disabled={count <= 1}
                        onClick={() => set({ count: stepCount(rec.count, -1) })}
                      >
                        <MinusIcon aria-hidden />
                      </Button>
                      {/* Plain text field (numeric keyboard on phones): no browser spin arrows next to our -/+. */}
                      <Input
                        id={`count-${v}`}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        className="w-12 text-center"
                        value={rec.count ?? ''}
                        onFocus={ev => ev.currentTarget.select()}
                        onChange={ev => {
                          // Empty while retyping; back to 1 if left empty.
                          const digits = ev.target.value.replace(/\D/g, '')
                          set({ count: digits === '' ? null : stepCount(Number(digits), 0) })
                        }}
                        onBlur={() => rec.count === null && set({ count: 1 })}
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={`${t('history.count')} +1`}
                        disabled={count >= MAX_DOSES}
                        onClick={() => set({ count: stepCount(rec.count, 1) })}
                      >
                        <PlusIcon aria-hidden />
                      </Button>
                    </div>
                    {needsFirstDate(v, rec) && (
                      <div className="col-span-2 mt-2">
                        <label htmlFor={`first-${v}`} className="text-xs font-bold text-muted-foreground">{t('history.firstDose')}</label>
                        <Input
                          id={`first-${v}`}
                          type="date"
                          max={REFERENCE_DATE}
                          aria-invalid={future(rec.first)}
                          aria-describedby={`first-${v}-hint`}
                          value={rec.first}
                          onChange={ev => set({ first: ev.target.value })}
                        />
                        <p id={`first-${v}-hint`} className="mt-1 text-xs text-muted-foreground">{t('history.firstDoseHint')}</p>
                      </div>
                    )}
                    {(future(rec.last) || future(rec.first)) && (
                      <p className="col-span-2 mt-1 flex items-center gap-1.5 text-sm font-bold text-destructive">
                        <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
                        {t('err.date')}
                      </p>
                    )}
                    {!rec.last && <p className="col-span-2 mt-1 text-sm font-bold text-status-unk">{t('history.needDate')}</p>}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
