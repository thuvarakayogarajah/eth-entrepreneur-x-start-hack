import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowLeftIcon, BoxIcon, CalendarCheckIcon, CircleCheckIcon, CircleHelpIcon, LockIcon, PrinterIcon, StethoscopeIcon, type LucideIcon } from 'lucide-react'

import { LanguageSwitch } from '@/components/AppHeader'
import { PathogenPoster } from '@/components/PathogenPoster'
import { Button } from '@/components/ui/button'
import { REFERENCE_DATE, type Assessment, type Group, type Note, type Vaccine } from '@/lib/rules'
import { useMessages } from '@/lib/messages'
import { fact, reportRows, reportSources } from '@/lib/report'
import { useSound } from '@/lib/useSound'
import { useScrollLock } from '@/lib/useScrollLock'
import { cn } from '@/lib/utils'
import { PATHOGENS_BY_VACCINE } from '@/three/pathogens'

// three.js is only downloaded when the 3D view is opened.
const PathogenStage = lazy(() => import('@/components/PathogenStage'))

/** Status pill per group: the patient's wording, colour plus icon (never colour alone). */
const STATUS: Record<Group, { Icon: LucideIcon; tone: string }> = {
  today: { Icon: CalendarCheckIcon, tone: 'bg-status-due-bg text-status-due' },
  doctor: { Icon: StethoscopeIcon, tone: 'bg-status-doc-bg text-status-doc' },
  missing: { Icon: CircleHelpIcon, tone: 'bg-status-unk-bg text-status-unk' },
  done: { Icon: CircleCheckIcon, tone: 'bg-status-ok-bg text-status-ok' },
}

const SECTION: Record<Group, { title: string; text?: string; Icon: LucideIcon; tone: string }> = {
  today: { title: 'pv.today', text: 'pv.todayText', Icon: CalendarCheckIcon, tone: 'border-primary bg-accent text-accent-foreground' },
  doctor: { title: 'pv.doctor', text: 'pv.doctorText', Icon: StethoscopeIcon, tone: 'border-status-doc bg-status-doc-bg text-status-doc' },
  missing: { title: 'pv.missing', text: 'pv.missingText', Icon: CircleHelpIcon, tone: 'border-status-unk bg-status-unk-bg text-status-unk' },
  done: { title: 'pv.done', Icon: CircleCheckIcon, tone: 'border-status-ok bg-status-ok-bg text-status-ok' },
}

/**
 * Plain-language view for the patient: big type, no rule details, its own language
 * (the patient may not speak the pharmacist's language). Printable as a take-home sheet.
 */
export function PatientView({ results, notes, person, canton, rulesVersion, lang, onLang, onClose }: {
  results: Assessment[]
  /** General notes from the engine; the sheet shows side effects when it explains at least one vaccination. */
  notes: Note[]
  /** The facts the answers rest on, as answered at the counter (never assumed). */
  person: { age: string; pregnant: boolean | null; immunodeficient: boolean | null; chronic: boolean | null }
  canton: string
  rulesVersion: string
  lang: string
  onLang: (l: string) => void
  onClose: () => void
}) {
  const { t, date } = useMessages(lang)
  const { play } = useSound()
  const back = useRef<HTMLButtonElement>(null)
  useScrollLock()

  // Keep the latest callback without re-running the effect (which would steal focus on every render).
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })
  // 3D view of the germs behind one vaccine; Escape closes it first, then the patient view.
  const [stageFor, setStageFor] = useState<Vaccine | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const stageOpen = useRef(false)
  useEffect(() => {
    stageOpen.current = stageFor !== null
  })
  const closeStage = () => {
    play('dismiss')
    setStageFor(null)
    requestAnimationFrame(() => opener.current?.focus())
  }
  const closeStageRef = useRef(closeStage)
  useEffect(() => {
    closeStageRef.current = closeStage
  })
  useEffect(() => {
    back.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (stageOpen.current ? closeStageRef.current() : onCloseRef.current())
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const by = (g: Group) => results.filter(r => r.group === g)
  const rows = reportRows(results)
  // Side effects only when the sheet explains a vaccination (recommended now or to discuss with a doctor).
  const sideEffects = results.some(a => a.group === 'today' || a.group === 'doctor') ? notes.find(n => n.key === 'n.sideEffects') : undefined
  const sources = reportSources(results, sideEffects ? [sideEffects] : [])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pv-title"
      lang={lang}
      className="patient-sheet fixed inset-0 z-50 overflow-auto"
    >
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-10 print:max-w-none print:p-0">
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <Button ref={back} variant="outline" size="lg" onClick={onClose}>
            <ArrowLeftIcon aria-hidden />
            {t('pv.close')}
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <LanguageSwitch value={lang} onChange={onLang} label={t('pv.language')} />
            <Button variant="outline" size="lg" onClick={() => {
                play('print')
                window.print()
              }}>
              <PrinterIcon aria-hidden />
              {t('pv.print')}
            </Button>
          </div>
        </div>

        {/* The report: a take-home sheet that reads like a document (header, person, overview table,
            explanations, sources, signature). Same layout on screen and on paper. */}
        <article className="mt-6 overflow-hidden rounded-2xl border bg-card print:mt-0 print:rounded-none print:border-0">
          <div aria-hidden className="h-2 bg-primary print-exact" />
          <div className="px-5 py-6 sm:px-8">
            <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
              <div>
                <h1 id="pv-title" className="text-3xl font-bold sm:text-4xl">
                  {t('pv.title')}
                </h1>
                <p className="mt-1 text-lg text-muted-foreground">{t('pv.subtitle', { app: t('app.title'), c: canton || '–' })}</p>
              </div>
              <p className="text-lg text-muted-foreground">{t('pv.date', { d: date(REFERENCE_DATE) })}</p>
            </header>

            {/* Person: what the answers rest on. No name is ever entered in the app; it is written on the sheet. */}
            <section aria-labelledby="pv-person" className="mt-6 rounded-xl bg-muted p-5 print-exact">
              <h2 id="pv-person" className="sr-only">{t('patient.title')}</h2>
              <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
                <span className="text-sm font-bold tracking-wide text-muted-foreground uppercase">{t('pv.name')}</span>
                <span aria-hidden className="min-w-48 flex-1 border-b border-foreground/40 pb-1" />
                <span className="text-sm text-muted-foreground italic">{t('pv.nameHint')}</span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-5">
                {[
                  ['patient.age', person.age ? `${person.age} ${t('patient.years')}` : '–'],
                  ['pv.canton', canton || '–'],
                  ['patient.pregnant', t(`pv.fact.${fact(person.pregnant)}`)],
                  ['patient.immuno', t(`pv.fact.${fact(person.immunodeficient)}`)],
                  ['patient.chronic', t(`pv.fact.${fact(person.chronic)}`)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{t(k)}</dt>
                    <dd className="text-lg font-bold">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <p className="mt-5 text-xl leading-relaxed print:text-base">{t('pv.intro')}</p>

            {/* Overview: every vaccine, what is on record and where it stands. */}
            <section aria-labelledby="pv-overview" className="mt-8 print:mt-5">
              <h2 id="pv-overview" className="flex items-center gap-3 text-2xl font-bold">
                <span aria-hidden className="h-7 w-1.5 rounded-full bg-primary print-exact" />
                {t('pv.overview')}
              </h2>
              <table className="mt-3 w-full border-collapse text-left text-lg print:text-base">
                <thead>
                  <tr className="bg-foreground text-background print-exact">
                    <th scope="col" className="rounded-tl-lg px-3 py-2 text-sm font-bold">{t('pv.col.vaccine')}</th>
                    <th scope="col" className="hidden px-3 py-2 text-sm font-bold sm:table-cell">{t('pv.col.last')}</th>
                    <th scope="col" className="hidden px-3 py-2 text-sm font-bold sm:table-cell">{t('pv.col.doses')}</th>
                    <th scope="col" className="rounded-tr-lg px-3 py-2 text-sm font-bold">{t('pv.col.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const st = STATUS[r.group]
                    return (
                      <tr key={r.v} className={cn('break-inside-avoid border-b align-top', i % 2 === 0 && 'bg-muted/60 print-exact')}>
                        <th scope="row" className="px-3 py-2.5 font-bold">
                          {t(`vaccine.${r.v}`)}
                          {/* On narrow screens the record moves under the name. */}
                          <span className="block text-base font-normal text-muted-foreground sm:hidden">
                            {r.last ? `${t('pv.col.last')}: ${date(r.last)}` : t('pv.noRecord')}
                          </span>
                        </th>
                        <td className="hidden px-3 py-2.5 whitespace-nowrap sm:table-cell">{r.last ? date(r.last) : '–'}</td>
                        <td className="hidden px-3 py-2.5 sm:table-cell">{r.doses ?? '–'}</td>
                        <td className="px-3 py-2.5">
                          <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-base font-bold whitespace-nowrap print-exact', st.tone)}>
                            <st.Icon aria-hidden className="size-4 shrink-0" />
                            {t(`pv.status.${r.group}`)}
                          </span>
                          {r.next && (
                            <span className="mt-1 block text-base text-muted-foreground">
                              {r.latest ? t('pv.nextWindow', { d: date(r.next), d2: date(r.latest) }) : t('pv.next', { d: date(r.next) })}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {rows.some(r => r.group === 'missing') && <p className="mt-3 text-lg">{t('pv.missingText')}</p>}
            </section>

            {/* Plain-language explanation of what is recommended or needs a doctor. */}
            {(['today', 'doctor'] as const).map(g => {
              const items = by(g)
              if (!items.length) return null
              const s = SECTION[g]
              return (
                <section key={g} className="mt-8 print:mt-5">
                  <h2 className="flex items-center gap-3 text-2xl font-bold">
                    <s.Icon aria-hidden className="size-8 shrink-0" />
                    {t(s.title)}
                  </h2>
                  <ul className="mt-3 space-y-3">
                    {items.map(a => (
                      <li key={a.v} className={cn('flex break-inside-avoid flex-col-reverse gap-4 rounded-xl border-l-8 p-5 sm:flex-row sm:items-center print:p-3.5 print-exact', s.tone)}>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-2xl font-bold print:text-xl">{t(`vaccine.${a.v}`)}</h3>
                          <p className="mt-2 text-xl leading-relaxed text-foreground print:mt-1 print:text-base">{t(`explainer.${a.v}`)}</p>
                          <p className="mt-2 text-xl leading-relaxed font-bold text-foreground print:mt-1 print:text-base">{t(s.text!)}</p>
                        </div>
                        {/* The germ picture is the button that opens the 3D view: outlined, with a small 3D badge. */}
                        <button
                          type="button"
                          aria-label={`${t('pathogen3d.show')}: ${t(`vaccine.${a.v}`)}`}
                          title={t('pathogen3d.show')}
                          onClick={e => {
                            opener.current = e.currentTarget
                            play('present')
                            setStageFor(a.v)
                          }}
                          className="germ-button group relative flex shrink-0 gap-1 self-start rounded-2xl border-2 border-current/30 bg-background/60 p-2 transition outline-none hover:border-current hover:bg-background focus-visible:ring-3 focus-visible:ring-ring/50 sm:self-center print:border-0 print:bg-transparent print:p-0 print:ring-0 print:focus-visible:ring-0"
                        >
                          {PATHOGENS_BY_VACCINE[a.v].map(id => (
                            <PathogenPoster key={id} id={id} className="size-24 transition-transform group-hover:scale-105 print:size-16" />
                          ))}
                          <span
                            aria-hidden
                            className="absolute -right-2 -bottom-2 flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-sm font-bold text-foreground shadow-sm print:hidden"
                          >
                            <BoxIcon className="size-4" />
                            3D
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}

            {sideEffects && (
              <section aria-labelledby="pv-side-effects" className="mt-8 break-inside-avoid print:mt-5">
                <h2 id="pv-side-effects" className="text-2xl font-bold">{t('n.sideEffectsTitle')}</h2>
                <p className="mt-2 text-xl leading-relaxed print:text-base">{t('n.sideEffects')}</p>
              </section>
            )}

            {/* Where the answers come from, then the limits of this sheet. */}
            <section aria-labelledby="pv-sources" className="mt-8 print:mt-5 break-inside-avoid rounded-xl bg-muted p-5 text-base print-exact">
              <h2 id="pv-sources" className="font-bold">{t('pv.sources')}</h2>
              <ul className="mt-1 space-y-0.5 text-muted-foreground">
                {sources.map(s => (
                  <li key={s.doc}>
                    {s.title} <span className="whitespace-nowrap">({s.version})</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-muted-foreground italic">{t('pv.general')}</p>
              <p className="mt-1 flex items-center gap-2 text-muted-foreground">
                <LockIcon aria-hidden className="size-4 shrink-0" />
                {t('pv.privacy')}
              </p>
              <p className="mt-3 border-t border-foreground/10 pt-2 text-sm text-muted-foreground">
                {t('pv.footer', { app: t('app.title'), v: rulesVersion, d: date(REFERENCE_DATE) })}
              </p>
            </section>

            {/* Signature lines for the pharmacist on the printed sheet. */}
            <div className="mt-12 grid break-inside-avoid gap-10 sm:grid-cols-2 print:mt-10 print:grid-cols-2">
              {['pv.reviewedBy', 'pv.dateSignature'].map(k => (
                <div key={k} className="border-t border-foreground/60 pt-1.5 text-sm text-muted-foreground">
                  {t(k)}
                </div>
              ))}
            </div>

          </div>
        </article>
      </div>

      {stageFor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(`vaccine.${stageFor}`)}
          className="patient-sheet fixed inset-0 z-[60] flex flex-col p-4 sm:p-8 print:hidden"
        >
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center gap-4">
                {PATHOGENS_BY_VACCINE[stageFor].map(id => (
                  <PathogenPoster key={id} id={id} className="max-h-[min(60vh,28rem)] min-w-0 flex-1" />
                ))}
              </div>
            }
          >
            <PathogenStage ids={PATHOGENS_BY_VACCINE[stageFor]} lang={lang} onClose={closeStage} />
          </Suspense>
        </div>
      )}
    </div>
  )
}
