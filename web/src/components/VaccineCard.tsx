import { useEffect, useMemo, useState } from 'react'
import { BanIcon, CalendarIcon, ChevronDownIcon, PlusIcon, ShieldCheckIcon, ShieldXIcon, StoreIcon, Undo2Icon } from 'lucide-react'

import { GermMedia } from '@/components/GermMedia'
import { CantonSourceBox, PassageSourceBox } from '@/components/SourceBox'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { LABEL_TONE, type Assessment } from '@/lib/rules'
import { cardSummary } from '@/lib/cardSummary'
import { CARD_HOVER_DELAY, createHoverIntent } from '@/lib/hoverIntent'
import { useMessages } from '@/lib/messages'
import { useSound } from '@/lib/useSound'
import { cn } from '@/lib/utils'
import { PATHOGENS_BY_VACCINE } from '@/three/pathogens'

function PharmacyChip({ a, canton }: { a: Assessment; canton: string }) {
  const { t } = useMessages()
  const { pharmacy: ok, doctorForPerson } = cardSummary(a)
  if (doctorForPerson) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-status-doc px-2 py-0.5 text-sm font-bold whitespace-nowrap text-status-doc">
        <StoreIcon aria-hidden className="size-3.5" />
        {t('results.notHerePerson')}
      </span>
    )
  }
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

/**
 * One vaccine as a card. Closed: germ picture, status, the pharmacy answer, the next date and the main reason.
 * Resting the pointer on it (or keyboard focus) brings the germ to life; clicking opens the card across the
 * full width with every reason, the calculation, coverage and sources.
 */
export function VaccineCard({ a, canton, open, onToggle, onAddDose, noneConfirmed, onNone }: {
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
  const [hover, setHover] = useState(false)
  const intent = useMemo(() => createHoverIntent(CARD_HOVER_DELAY, setHover), [])
  useEffect(() => intent.dispose, [intent])
  const { play } = useSound()
  const panelId = `card-${a.v}-details`
  const s = cardSummary(a)

  return (
    <li
      id={`card-${a.v}`}
      style={{ viewTransitionName: `vcard-${a.v}` }}
      className={cn(
        'scroll-mt-4 overflow-hidden rounded-2xl border bg-card transition-shadow',
        open ? 'col-span-full shadow-lg' : 'hover:shadow-md',
      )}
      onPointerEnter={e => e.pointerType === 'mouse' && intent.enter()}
      onPointerLeave={() => intent.leave()}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        onFocus={e => e.currentTarget.matches(':focus-visible') && intent.enter()}
        onBlur={() => intent.leave()}
        className={cn(
          'w-full text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
          open ? 'grid gap-x-5 sm:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] sm:items-center' : 'flex flex-col',
        )}
      >
        <GermMedia ids={PATHOGENS_BY_VACCINE[a.v]} live={open || hover} className={cn('bg-muted/50', open ? 'h-52 sm:h-60' : 'h-32')} />
        <div className="min-w-0 p-4">
          <div className="flex items-start gap-2">
            <span className="mr-auto text-lg leading-tight font-bold">{t(`vaccine.${a.v}`)}</span>
            <ChevronDownIcon aria-hidden className={cn('mt-0.5 size-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
          </div>
          {/* Two separate answers: is a dose recommended (needs the history), and may this pharmacy give it (canton). */}
          <dl className="mt-3 space-y-2.5">
            <div>
              <dt className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{t('card.recommendation')}</dt>
              <dd className="mt-1">
                <StatusBadge tone={LABEL_TONE[a.label]}>{t(`label.${a.label}`)}</StatusBadge>
                {s.next && (
                  <span className="mt-1.5 flex items-center gap-1 text-sm font-bold">
                    <CalendarIcon aria-hidden className="size-4" />
                    {s.next.to ? t('results.nextWindow', { d: date(s.next.from), d2: date(s.next.to) }) : t('results.next', { d: date(s.next.from) })}
                  </span>
                )}
                {s.reason && <span className={cn('mt-1 block text-sm text-muted-foreground', !open && 'line-clamp-2')}>{msg(s.reason)}</span>}
              </dd>
            </div>
            <div className="border-t pt-2.5">
              <dt className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{t('card.pharmacy')}</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-1.5">
                <PharmacyChip a={a} canton={canton} />
                {s.notCovered && (
                  <span className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm font-bold whitespace-nowrap text-muted-foreground">
                    <ShieldXIcon aria-hidden className="size-3.5" />
                    {t(`${a.coverage.key}Short`)}
                  </span>
                )}
              </dd>
            </div>
          </dl>
          <span className="sr-only">{t(open ? 'results.hideDetails' : 'results.details')}</span>
        </div>
      </button>

      {open && (
        <div id={panelId} className="space-y-4 border-t px-4 pt-4 pb-5">
          {a.last && <p className="text-sm text-muted-foreground">{t('results.lastDose', { d: date(a.last), n: a.doses })}</p>}
          {a.label === 'missing' && (
            <div className="flex flex-wrap gap-2">
              <Button onClick={onAddDose}>
                <PlusIcon aria-hidden />
                {t('history.add')}
              </Button>
              <Button variant="outline" onClick={() => onNone(true)}>
                <BanIcon aria-hidden />
                {t('history.notVaccinated')}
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
            </ul>
          </section>

          {a.pharmacy.msgs.length > 0 && (
            <section>
              <h4 className="font-bold">{t('card.pharmacy')}</h4>
              {s.doctorForPerson && <p className="mt-1 font-bold text-status-doc">{t('card.pharmacyPerson')}</p>}
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {a.pharmacy.msgs.map((m, i) => (
                  <li key={i}>{msg(m)}</li>
                ))}
              </ul>
            </section>
          )}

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
            {a.pharmacy.sources.map((s, i) => <CantonSourceBox key={i} source={s} />)}
            {a.coverage.source && <PassageSourceBox title={t('card.coverageSource')} source={a.coverage.source} />}
          </section>
        </div>
      )}
    </li>
  )
}
