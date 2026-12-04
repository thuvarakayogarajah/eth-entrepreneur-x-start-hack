import { useState } from 'react'
import { ChevronDownIcon, MaximizeIcon, PrinterIcon, ShieldCheckIcon, StoreIcon, XIcon } from 'lucide-react'

import { CantonSourceBox, RuleSourceBox } from '@/components/SourceBox'
import { Button } from '@/components/ui/button'
import { pharmacyText, useMessages } from '@/lib/messages'
import { STATUS_STYLE } from '@/lib/status'
import { cn } from '@/lib/utils'
import type { Evaluation, PharmacyDecision, Vaccine } from '@/demo/engine'

function Fact({ icon: Icon, label, children }: { icon: typeof StoreIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-lg border bg-card p-3">
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
      <div>
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="font-bold">{children}</div>
      </div>
    </div>
  )
}

export function ResultCard({ vaccine, canton, result, pharmacy }: {
  vaccine: Vaccine
  canton: string
  result: Evaluation
  pharmacy: PharmacyDecision
}) {
  const { t, msg, date } = useMessages()
  const [showCalc, setShowCalc] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const due = result.status === 'DUE'
  const { tone, border, Icon } = STATUS_STYLE[result.status]

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold">{t(`vaccine.${vaccine}`)}</h2>

      {/* The answer first: readable at a glance from across the counter. */}
      <div role="status" className={cn('flex items-center gap-4 rounded-xl border-l-8 p-4', tone, border)}>
        <Icon aria-hidden className="size-10 shrink-0" />
        <div>
          <div className="text-3xl leading-tight font-bold">{t(`status.${result.status}`)}</div>
          {result.next && <div className="mt-1 font-bold">{t('card.nextDate', { d: date(result.next) })}</div>}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Fact icon={StoreIcon} label={`${t('card.pharmacy')} (${canton})`}>
          {pharmacyText(t, result, pharmacy)}
        </Fact>
        <Fact icon={ShieldCheckIcon} label={t('card.coverage')}>
          <span className="font-normal">{t('card.coverageText')}</span>
        </Fact>
      </div>

      <section>
        <h3 className="mb-1 font-bold">{t('card.reasons')}</h3>
        <ul className="list-disc space-y-1 pl-5">
          {result.reasons.map((m, i) => (
            <li key={i}>{msg(m)}</li>
          ))}
          {due && pharmacy.msgs.map((m, i) => <li key={`c${i}`}>{msg(m)}</li>)}
        </ul>
        {result.calc.length > 0 && (
          <div className="mt-3">
            <Button variant="outline" aria-expanded={showCalc} onClick={() => setShowCalc(s => !s)}>
              {t(showCalc ? 'card.hideCalc' : 'card.showCalc')}
              <ChevronDownIcon aria-hidden className={cn('transition-transform', showCalc && 'rotate-180')} />
            </Button>
            {showCalc && (
              <ol className="mt-2 list-decimal space-y-1 rounded-lg border border-dashed bg-muted px-8 py-3">
                {result.calc.map((m, i) => (
                  <li key={i}>{msg(m)}</li>
                ))}
              </ol>
            )}
          </div>
        )}
      </section>

      <section>
        <h3 className="font-bold">{t('card.sources')}</h3>
        <RuleSourceBox />
        {due && pharmacy.sources.map((s, i) => <CantonSourceBox key={i} source={s} />)}
      </section>

      <section
        aria-label={t('patient.heading', { v: t(`vaccine.${vaccine}`) })}
        className={cn(
          'patient-sheet rounded-xl border-2 border-primary/30 bg-card p-5',
          fullscreen && 'fixed inset-0 z-50 m-0 overflow-auto rounded-none border-0 p-10 text-2xl leading-relaxed',
        )}
      >
        <h3 className={cn('mb-2 text-lg font-bold', fullscreen && 'text-4xl')}>
          {t('patient.heading', { v: t(`vaccine.${vaccine}`) })}
        </h3>
        <p className="mb-2">
          {t(`explainer.${vaccine}`)} <i className="text-[0.85em] text-muted-foreground">({t('patient.general')})</i>
        </p>
        <p>
          {t(`patient.${result.status}`)}
          {result.next && ` ${t('patient.next', { d: date(result.next) })}`}
          {result.status !== 'UNKNOWN' && ` ${t('patient.bring')}`}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant={fullscreen ? 'default' : 'outline'} size={fullscreen ? 'lg' : 'default'} onClick={() => setFullscreen(f => !f)}>
            {fullscreen ? <XIcon aria-hidden /> : <MaximizeIcon aria-hidden />}
            {t(fullscreen ? 'patient.close' : 'patient.show')}
          </Button>
          <Button variant="outline" size={fullscreen ? 'lg' : 'default'} onClick={() => window.print()}>
            <PrinterIcon aria-hidden />
            {t('patient.print')}
          </Button>
        </div>
      </section>
    </div>
  )
}
