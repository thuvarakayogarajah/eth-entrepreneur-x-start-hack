import { useTranslation } from 'react-i18next'

import { BookletEntries } from '@/components/BookletEntries'
import { HistoryRows } from '@/components/HistoryRows'
import { PhoneScan } from '@/components/PhoneScan'
import { Card, CardContent } from '@/components/ui/card'
import { EMPTY_REVIEW } from '@/lib/bookletApi'
import { fromBooklet, withoutBooklet } from '@/lib/history'
import type { Vaccine } from '@/lib/rules'
import { ageOn, type PatientState } from '@/lib/patient'

export function HistoryCard({ value, onChange, focus }: {
  value: PatientState
  onChange: (patch: Partial<PatientState>) => void
  /** Vaccine whose last-dose date to focus (from "add dose" on a result card). */
  focus: { v: Vaccine; k: number } | null
}) {
  const { t } = useTranslation()
  const { history, booklet, review } = value

  return (
    <Card>
      <CardContent>
        <h2 className="text-lg font-bold">{t('history.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('history.hint')}</p>

        {/* The booklet is scanned in the mobile app and sent straight to this browser; checked in the review below. */}
        <div className="mt-4">
          <PhoneScan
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
          </PhoneScan>
        </div>

        {/* One block per vaccine: vaccinated or not; if vaccinated, only the last dose and how many doses
            (the engine needs nothing else, except the first TBE dose when there are exactly two). */}
        {/* Or type it in: the same history, without the phone. */}
        <div className="mt-6 flex items-center gap-3 text-sm font-bold text-muted-foreground">
          <span aria-hidden className="h-px flex-1 bg-border" />
          {t('history.orManual')}
          <span aria-hidden className="h-px flex-1 bg-border" />
        </div>

        <HistoryRows className="mt-4" history={history} onHistory={h => onChange({ history: h })} focus={focus} />
      </CardContent>
    </Card>
  )
}
