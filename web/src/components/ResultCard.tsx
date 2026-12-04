import { useState } from 'react'

import { CantonSourceBox, RuleSourceBox } from '@/components/SourceBox'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { pharmacyText, useMessages } from '@/lib/messages'
import { cn } from '@/lib/utils'
import type { Evaluation, PharmacyDecision, Vaccine } from '@/demo/engine'

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-1 text-sm text-muted-foreground">{label}</div>
      {children}
    </div>
  )
}

export function ResultCard({ vaccine, result, pharmacy }: { vaccine: Vaccine; result: Evaluation; pharmacy: PharmacyDecision }) {
  const { t, msg, date } = useMessages()
  const [showCalc, setShowCalc] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const due = result.status === 'DUE'

  return (
    <div>
      <h2 className="text-xl font-semibold">{t(`vaccine.${vaccine}`)}</h2>

      <div className="my-4 grid gap-3 sm:grid-cols-3">
        <Cell label={t('card.status')}>
          <StatusBadge tone={result.status}>{t(`status.${result.status}`)}</StatusBadge>
        </Cell>
        <Cell label={t('card.pharmacy')}>{pharmacyText(t, result, pharmacy)}</Cell>
        <Cell label={t('card.coverage')}>
          <span className="text-sm">{t('card.coverageText')}</span>
        </Cell>
      </div>

      <div className="font-semibold">{t('card.reasons')}</div>
      <ul className="my-1 list-disc pl-5">
        {result.reasons.map((m, i) => (
          <li key={i}>{msg(m)}</li>
        ))}
        {due && pharmacy.msgs.map((m, i) => <li key={`c${i}`}>{msg(m)}</li>)}
      </ul>

      {result.calc.length > 0 && (
        <>
          <Button variant="outline" size="sm" aria-expanded={showCalc} onClick={() => setShowCalc(s => !s)}>
            {t(showCalc ? 'card.hideCalc' : 'card.showCalc')}
          </Button>
          {showCalc && (
            <ul className="mt-2 list-disc rounded-lg border border-dashed bg-muted px-8 py-3 text-sm">
              {result.calc.map((m, i) => (
                <li key={i}>{msg(m)}</li>
              ))}
            </ul>
          )}
        </>
      )}

      <RuleSourceBox />
      {due && pharmacy.sources.map((s, i) => <CantonSourceBox key={i} source={s} />)}

      <section
        className={cn(
          'patient-sheet mt-4 rounded-xl border-2 p-4',
          fullscreen && 'fixed inset-0 z-50 m-0 overflow-auto rounded-none border-0 bg-card p-8 text-2xl',
        )}
      >
        <h3 className={cn('mb-2 font-semibold', fullscreen && 'text-3xl')}>
          {t('patient.heading', { v: t(`vaccine.${vaccine}`) })}
        </h3>
        <p className="mb-2">
          {t(`explainer.${vaccine}`)} <i className="text-[0.8em] text-muted-foreground">({t('patient.general')})</i>
        </p>
        <p>
          {t(`patient.${result.status}`)}
          {result.next && ` ${t('patient.next', { d: date(result.next) })}`}
          {result.status !== 'UNKNOWN' && ` ${t('patient.bring')}`}
        </p>
        <div className="mt-3 flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setFullscreen(f => !f)}>
            {t(fullscreen ? 'patient.close' : 'patient.show')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            {t('patient.print')}
          </Button>
        </div>
      </section>
    </div>
  )
}
