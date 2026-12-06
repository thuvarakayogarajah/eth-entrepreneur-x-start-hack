import { useEffect } from 'react'
import { BanIcon, BookOpenIcon, CircleAlertIcon, MinusIcon, PlusIcon, SyringeIcon, Undo2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/DateInput'
import { Input } from '@/components/ui/input'
import { EMPTY_RECORD, MAX_DOSES, needsFirstDate, stepCount, VACCINATED, type History, type VaccineHistory } from '@/lib/history'
import { historyRows } from '@/lib/historyRows'
import { REFERENCE_DATE, type Vaccine } from '@/lib/rules'
import { cn } from '@/lib/utils'

/**
 * Per vaccine: "not vaccinated" / "vaccinated"; if vaccinated, only the last dose and how many doses (the engine
 * needs nothing else, except the first TBE dose when there are exactly two). Used in the history step for all
 * vaccines and on the overview for the ones the results still need.
 */
export function HistoryRows({ history, onHistory, only, focus, className }: {
  history: History
  onHistory: (h: History) => void
  /** Limit to these vaccines (fixed order kept). */
  only?: readonly Vaccine[]
  /** Vaccine whose last-dose date to focus (k changes on every request, so it refocuses). */
  focus?: { v: Vaccine; k: number } | null
  className?: string
}) {
  const { t } = useTranslation()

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
    onHistory(next)
  }

  return (
<ul className={cn('grid gap-2 md:grid-cols-2 xl:grid-cols-3', className)}>
      {historyRows(history, only).map(({ v, rec, none, vaccinated }) => {
        const name = t(`vaccine.${v}`)
        const future = (d: string) => !!d && d > REFERENCE_DATE
        // An edit replaces the booklet's dose list with what is typed.
        const set = (patch: Partial<VaccineHistory>) => setRecord(v, { ...rec, ...patch, doses: undefined })
        // Nothing chosen yet: ask "vaccinated or not" first; the date and dose count only follow "vaccinated".
        const count = rec.count ?? 1
        return (
          <li key={v} className="rounded-lg border bg-card p-3">
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1">
                <span className="font-bold">{name}</span>
                {rec.src === 'booklet' && (
                  <span className="flex items-center gap-1 text-sm text-muted-foreground">
                    <BookOpenIcon aria-hidden className="size-4" />
                    {t('history.fromBooklet')}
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
                <DateInput
                  id={`last-${v}`}
                  max={REFERENCE_DATE}
                  aria-invalid={future(rec.last)}
                  value={rec.last}
                  partial
                  onChange={iso => set({ last: iso })}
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
                    <DateInput
                      id={`first-${v}`}
                      max={REFERENCE_DATE}
                      aria-invalid={future(rec.first)}
                      aria-describedby={`first-${v}-hint`}
                      value={rec.first}
                      partial
                      onChange={iso => set({ first: iso })}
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
  )
}
