import { useState } from 'react'
import { BanIcon, CalendarIcon, ChevronDownIcon, PlusIcon, ShieldCheckIcon, ShieldXIcon, StoreIcon, Undo2Icon } from 'lucide-react'

import { CantonSourceBox, PassageSourceBox } from '@/components/SourceBox'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { LABEL_TONE, type Assessment } from '@/lib/rules'
import { useMessages } from '@/lib/messages'
import { useSound } from '@/lib/useSound'
import { cn } from '@/lib/utils'

function PharmacyChip({ a, canton }: { a: Assessment; canton: string }) {
  const { t } = useMessages()
  if (!a.actionable) return null
  const ok = a.pharmacy.ok
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm font-bold whitespace-nowrap',
        ok === true ? 'border-status-ok text-status-ok' : ok === false ? 'border-status-doc text-status-doc' : 'text-muted-foreground',
      )}
    >
      <StoreIcon aria-hidden className="size-3.5" />
      {ok === true ? t('results.here') : ok === false ? t('results.notHere') : t('results.cantonUnknown')}
      {canton && ok !== null && <span className="font-normal">({canton})</span>}
    </span>
  )
}

export function VaccineRow({ a, canton, open, onToggle, onAddDose, noneConfirmed, onNone }: {
  a: Assessment
  canton: string
  open: boolean
  onToggle: () => void
  onAddDose: () => void
  noneConfirmed: boolean
  onNone: (none: boolean) => void
}) {
  const { t, msg, date } = useMessages()
  const [showCalc, setShowCalc] = useState(false)
  const { play } = useSound()
  const panelId = `row-${a.v}`
  const first = a.reasons[0]

  return (
    <li className={cn('rounded-xl border bg-card transition-shadow', open && 'shadow-md')}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex w-full items-start gap-3 rounded-xl p-3 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-4"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-lg font-bold">{t(`vaccine.${a.v}`)}</span>
            <StatusBadge tone={LABEL_TONE[a.label]}>{t(`label.${a.label}`)}</StatusBadge>
            <PharmacyChip a={a} canton={canton} />
            {a.coverage.source && (
              <span className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm font-bold whitespace-nowrap text-muted-foreground">
                <ShieldXIcon aria-hidden className="size-3.5" />
                {t(`${a.coverage.key}Short`)}
              </span>
            )}
          </div>
          {first && <p className="mt-1 text-muted-foreground">{msg(first)}</p>}
          {(a.next || a.last) && (
            <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
              {a.next && (
                <span className="inline-flex items-center gap-1 font-bold text-foreground">
                  <CalendarIcon aria-hidden className="size-4" />
                  {a.latest ? t('results.nextWindow', { d: date(a.next), d2: date(a.latest) }) : t('results.next', { d: date(a.next) })}
                </span>
              )}
              {a.last && <span>{t('results.lastDose', { d: date(a.last), n: a.doses })}</span>}
            </p>
          )}
        </div>
        <span className="mt-1 hidden items-center gap-1 text-sm font-bold text-muted-foreground sm:flex">
          {t(open ? 'results.hideDetails' : 'results.details')}
        </span>
        <ChevronDownIcon aria-hidden className={cn('mt-1.5 size-5 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div id={panelId} className="space-y-4 border-t px-3 pt-3 pb-4 sm:px-4">
          {a.label === 'missing' && (
            <div className="flex flex-wrap gap-2">
              <Button onClick={onAddDose}>
                <PlusIcon aria-hidden />
                {t('history.add')}
              </Button>
              <Button variant="outline" onClick={() => onNone(true)}>
                <BanIcon aria-hidden />
                {t('history.none')}
              </Button>
            </div>
          )}
          {noneConfirmed && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-bold">{t('history.noneConfirmed')}</span>
              <Button variant="ghost" size="sm" onClick={() => onNone(false)}>
                <Undo2Icon aria-hidden />
                {t('app.undo')}
              </Button>
            </div>
          )}

          <section>
            <h4 className="font-bold">{t('card.reasons')}</h4>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {a.reasons.map((m, i) => (
                <li key={i}>{msg(m)}</li>
              ))}
              {a.actionable && a.pharmacy.msgs.map((m, i) => <li key={`c${i}`}>{msg(m)}</li>)}
            </ul>
          </section>

          {a.calc.length > 0 && (
            <section>
              <Button variant="outline" size="sm" aria-expanded={showCalc} onClick={() => {
                play(showCalc ? 'collapse' : 'expand')
                setShowCalc(s => !s)
              }}>
                {t(showCalc ? 'card.hideCalc' : 'card.showCalc')}
                <ChevronDownIcon aria-hidden className={cn('transition-transform', showCalc && 'rotate-180')} />
              </Button>
              {showCalc && (
                <ol className="mt-2 list-decimal space-y-1 rounded-lg border border-dashed bg-muted px-8 py-3">
                  {a.calc.map((m, i) => (
                    <li key={i}>{msg(m)}</li>
                  ))}
                </ol>
              )}
            </section>
          )}

          <p className="flex items-start gap-2 text-sm">
            <ShieldCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span>
              <span className="block font-bold">{t('card.coverage')}</span>
              {t(a.coverage.key)}
            </span>
          </p>

          <section>
            <h4 className="font-bold">{t('card.sources')}</h4>
            {a.sources.map((src, i) => (
              <PassageSourceBox key={i} title={t(src.passage ? 'card.source' : 'card.whereToCheck')} source={src} />
            ))}
            {a.actionable && a.pharmacy.sources.map((s, i) => <CantonSourceBox key={i} source={s} />)}
            {a.coverage.source && <PassageSourceBox title={t('card.coverageSource')} source={a.coverage.source} />}
          </section>
        </div>
      )}
    </li>
  )
}
