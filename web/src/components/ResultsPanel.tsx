import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  CalendarClockIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  LayersIcon,
  MapPinIcon,
  MessageCircleQuestionIcon,
  OctagonAlertIcon,
  PresentationIcon,
  ServerCrashIcon,
  StethoscopeIcon,
  TriangleAlertIcon,
  UserRoundIcon,
  type LucideIcon,
} from 'lucide-react'

import { RiskQuestion } from '@/components/RiskQuestion'
import { HistoryRows } from '@/components/HistoryRows'
import { CantonSourceBox, PassageSourceBox } from '@/components/SourceBox'
import { VaccineCard } from '@/components/VaccineCard'
import { Button } from '@/components/ui/button'
import { GROUP_ORDER, type Assessment, type Group, type Msg, type Note, type RiskFlag, type SituationResult, type Vaccine } from '@/lib/rules'
import { useMessages } from '@/lib/messages'
import { cn } from '@/lib/utils'
import type { History } from '@/lib/history'
import { useSound } from '@/lib/useSound'
import { canAnimateNow, prefersReducedMotion } from '@/three/canAnimate'
import { PATHOGENS_BY_VACCINE } from '@/three/pathogens'

const GROUP_STYLE: Record<Group, { Icon: LucideIcon; tone: string }> = {
  today: { Icon: CalendarClockIcon, tone: 'bg-status-due-bg text-status-due' },
  doctor: { Icon: StethoscopeIcon, tone: 'bg-status-doc-bg text-status-doc' },
  missing: { Icon: CircleHelpIcon, tone: 'bg-status-unk-bg text-status-unk' },
  done: { Icon: CircleCheckIcon, tone: 'bg-status-ok-bg text-status-ok' },
}

export function ResultsPanel({ error, results, questions, answers, onAnswer, stops, situations, notes, canton, ready, none, onAddDose, onNone, onPickCanton, onShowPatient, history, onHistory, historyNeeded, focus }: {
  /** The rules engine (local API) did not answer. */
  error: boolean
  results: Assessment[]
  /** Unanswered risk checks that would change at least one result. */
  questions: RiskFlag[]
  answers: Record<RiskFlag, boolean | null>
  onAnswer: (f: RiskFlag, v: boolean | null) => void
  stops: Msg[]
  /** Pharmacy or doctor for each special situation ticked on the patient card (R6.1). */
  situations: SituationResult[]
  /** General notes from the engine; "given together" is shown with the vaccines possible today. */
  notes: Note[]
  canton: string
  ready: boolean
  none: Vaccine[]
  onAddDose: (v: Vaccine) => void
  onNone: (v: Vaccine, none: boolean) => void
  onPickCanton: () => void
  onShowPatient: () => void
  history: History
  onHistory: (h: History) => void
  /** Vaccines whose result is missing because of the history: their entry fields are shown under "Missing information". */
  historyNeeded: Vaccine[]
  focus: { v: Vaccine; k: number } | null
}) {
  const { t, msg } = useMessages()
  const { play } = useSound()
  const [open, setOpen] = useState<Vaccine | null>(null)

  // Warm up the 3D code and the germ models while the browser is idle, so the first hover starts at once.
  const germKey = results.map(r => r.v).join(',')
  useEffect(() => {
    if (!germKey || !canAnimateNow()) return
    const warm = () => {
      void import('@/components/GermCanvas')
      void import('@/three/load').then(({ loadPathogen }) => {
        const ids = new Set(germKey.split(',').flatMap(v => PATHOGENS_BY_VACCINE[v as Vaccine]))
        for (const id of [...ids, 'antibody' as const]) loadPathogen(id).catch(() => {})
      })
      void import('@/three/sharedStages').then(({ warmUp }) => warmUp(['influenza']))
    }
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (h: number) => void }
    if (w.requestIdleCallback) {
      const h = w.requestIdleCallback(warm)
      return () => w.cancelIdleCallback?.(h)
    }
    const h = window.setTimeout(warm, 500)
    return () => clearTimeout(h)
  }, [germKey])

  if (ready && error) {
    return (
      <div role="alert" className="flex min-h-80 flex-col items-center justify-center gap-3 rounded-xl border-2 border-destructive p-8 text-center text-destructive">
        <ServerCrashIcon aria-hidden className="size-12" />
        <p className="max-w-md text-lg font-bold">{t('results.engineDown')}</p>
      </div>
    )
  }

  if (!ready) {
    return (
      <div className="flex min-h-80 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 text-center text-muted-foreground">
        <UserRoundIcon aria-hidden className="size-12" />
        <p className="max-w-sm text-lg">{t('results.start')}</p>
      </div>
    )
  }

  /** Open or close a card; the card grows into place with a view transition where the browser has one. */
  function toggle(v: Vaccine) {
    const opening = open !== v
    play(opening ? 'expand' : 'collapse')
    const run = () => flushSync(() => setOpen(opening ? v : null))
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }
    const done = doc.startViewTransition && !prefersReducedMotion() ? doc.startViewTransition(run).finished : (run(), Promise.resolve())
    if (opening) void done.then(() => document.getElementById(`card-${v}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  const groups = GROUP_ORDER.map(g => ({ g, items: results.filter(r => r.group === g) })).filter(x => x.items.length)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-xl font-bold">{t('results.title')}</h2>
        <Button
          size="lg"
          onClick={() => {
            play('present')
            onShowPatient()
          }}
        >
          <PresentationIcon aria-hidden />
          {t('results.showPatient')}
        </Button>
      </div>

      {/* Summary: what to do, at a glance. Each chip jumps to its group. */}
      <nav aria-label={t('results.title')} className="flex flex-wrap gap-2">
        {GROUP_ORDER.map(g => {
          const n = results.filter(r => r.group === g).length
          const { Icon, tone } = GROUP_STYLE[g]
          return (
            <a
              key={g}
              href={`#group-${g}`}
              aria-disabled={n === 0}
              className={cn(
                'flex items-center gap-2 rounded-lg px-3 py-2 font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                n ? tone : 'pointer-events-none bg-muted text-muted-foreground',
              )}
            >
              <Icon aria-hidden className="size-5" />
              <span className="text-2xl leading-none">{n}</span>
              <span className="text-sm">{t(`group.${g}`)}</span>
            </a>
          )
        })}
      </nav>

      {!canton && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-status-unk bg-status-unk-bg p-3 font-bold text-status-unk">
          <MapPinIcon aria-hidden className="size-5 shrink-0" />
          <span className="mr-auto">{t('results.needCanton')}</span>
          <Button onClick={onPickCanton}>{t('app.pickCanton')}</Button>
        </div>
      )}

      {questions.length > 0 && (
        <section aria-labelledby="open-questions" className="rounded-xl border-2 border-dashed border-status-unk bg-status-unk-bg/50 p-4">
          <h3 id="open-questions" className="flex items-center gap-2 text-lg font-bold">
            <MessageCircleQuestionIcon aria-hidden className="size-6 shrink-0" />
            {t('results.questions')}
          </h3>
          <p className="mb-3 text-sm text-muted-foreground">{t('results.questionsHint')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {questions.map(f => (
              <RiskQuestion key={f} idPrefix="rq" flag={f} value={answers[f]} onChange={v => onAnswer(f, v)} />
            ))}
          </div>
        </section>
      )}

      {stops.length > 0 && (
        <div role="alert" className="rounded-xl border-l-8 border-status-doc bg-status-doc-bg p-4 text-status-doc">
          <p className="flex items-center gap-2 text-lg font-bold">
            <OctagonAlertIcon aria-hidden className="size-6 shrink-0" />
            {t('results.hardStop')}
          </p>
          <ul className="mt-1 list-disc pl-12">
            {stops.map((m, i) => (
              <li key={i}>{msg(m)}</li>
            ))}
          </ul>
        </div>
      )}

      {situations.length > 0 && (
        <section aria-labelledby="situations-title">
          <h3 id="situations-title" className="mb-2 flex items-center gap-2 font-bold text-muted-foreground">
            <TriangleAlertIcon aria-hidden className="size-5" />
            {t('results.situations')}
          </h3>
          <ul className="space-y-2">
            {situations.map(s => (
              <SituationCard key={s.id} s={s} />
            ))}
          </ul>
        </section>
      )}

      {groups.map(({ g, items }) => {
        const { Icon } = GROUP_STYLE[g]
        return (
          <section key={g} id={`group-${g}`} aria-labelledby={`group-${g}-title`} className="scroll-mt-4">
            <h3 id={`group-${g}-title`} className="mb-3 flex items-center gap-2.5 text-2xl font-bold">
              <Icon aria-hidden className="size-7 text-muted-foreground" />
              {t(`group.${g}`)}
              <span className="text-muted-foreground">· {items.length}</span>
            </h3>
            {g === 'missing' && historyNeeded.length > 0 && (
              <div className="mb-4 rounded-xl border-2 border-dashed border-status-unk bg-status-unk-bg/40 p-4">
                <p className="font-bold">{t('results.fillIn')}</p>
                <p className="text-sm text-muted-foreground">{t('results.fillInHint')}</p>
                <HistoryRows className="mt-3" history={history} onHistory={onHistory} only={historyNeeded} focus={focus} />
              </div>
            )}
            {g === 'today' && notes.filter(n => n.key === 'n.together').map(n => <TogetherNote key={n.key} n={n} />)}
            <ul className="grid grid-flow-row-dense gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {items.map(a => (
                <VaccineCard
                  key={a.v}
                  a={a}
                  canton={canton}
                  open={open === a.v}
                  onToggle={() => toggle(a.v)}
                  onAddDose={() => onAddDose(a.v)}
                  noneConfirmed={none.includes(a.v)}
                  onNone={n => onNone(a.v, n)}
                />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/** The engine's "given together" note (D01 p. 43) for the vaccines possible today, passages behind Details. */
function TogetherNote({ n }: { n: Note }) {
  const { t } = useMessages()
  const [open, setOpen] = useState(false)
  return (
    <div className="mb-4 rounded-xl border-l-8 border-status-ok bg-status-ok-bg p-4">
      <p className="flex items-center gap-2 font-bold text-status-ok">
        <LayersIcon aria-hidden className="size-5" />
        {t('n.togetherTitle')}
      </p>
      <p className="mt-1 text-sm text-foreground">{t('n.together')}</p>
      <Button variant="ghost" size="sm" className="mt-1 -ml-2 text-foreground" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t(open ? 'results.hideDetails' : 'results.details')}
      </Button>
      {open && (
        <div className="text-foreground">
          {n.sources.map((src, i) => (
            <PassageSourceBox key={i} title={t('card.source')} source={src} />
          ))}
        </div>
      )}
    </div>
  )
}

/** One special situation: pharmacy or doctor, the reasons and the exact passages (R6.4: neutral, with source). */
function SituationCard({ s }: { s: SituationResult }) {
  const { t, msg } = useMessages()
  const [open, setOpen] = useState(false)
  const verdict =
    s.ok === true
      ? { key: 'results.situationPharmacy', Icon: CircleCheckIcon, tone: 'border-status-ok bg-status-ok-bg text-status-ok' }
      : s.ok === false
        ? { key: 'results.situationDoctor', Icon: StethoscopeIcon, tone: 'border-status-doc bg-status-doc-bg text-status-doc' }
        : { key: 'results.situationAsk', Icon: CircleHelpIcon, tone: 'border-status-unk bg-status-unk-bg text-status-unk' }
  const hasSources = s.sources.length > 0 || s.canton.length > 0
  return (
    <li className={cn('rounded-xl border-l-8 p-4', verdict.tone)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="mr-auto font-bold text-foreground">{t(`situation.${s.id}`)}</span>
        <span className="flex items-center gap-1.5 font-bold">
          <verdict.Icon aria-hidden className="size-5" />
          {t(verdict.key)}
        </span>
      </div>
      <ul className="mt-1 list-disc pl-5 text-sm text-foreground">
        {s.reasons.map((m, i) => (
          <li key={i}>{msg(m)}</li>
        ))}
      </ul>
      {hasSources && (
        <>
          <Button variant="ghost" size="sm" className="mt-1 -ml-2 text-foreground" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t(open ? 'results.hideDetails' : 'results.details')}
          </Button>
          {open && (
            <div className="text-foreground">
              {s.sources.map((src, i) => (
                <PassageSourceBox key={i} title={t(src.passage ? 'card.source' : 'card.whereToCheck')} source={src} />
              ))}
              {s.canton.map((c, i) => (
                <CantonSourceBox key={`c${i}`} source={c} />
              ))}
            </div>
          )}
        </>
      )}
    </li>
  )
}
