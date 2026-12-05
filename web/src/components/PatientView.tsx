import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowLeftIcon, BoxIcon, CalendarCheckIcon, CircleCheckIcon, CircleHelpIcon, LockIcon, PrinterIcon, StethoscopeIcon, type LucideIcon } from 'lucide-react'

import { LanguageSwitch } from '@/components/AppHeader'
import { PathogenPoster } from '@/components/PathogenPoster'
import { Button } from '@/components/ui/button'
import { REFERENCE_DATE, type Assessment, type Group, type Vaccine } from '@/lib/rules'
import { useMessages } from '@/lib/messages'
import { useSound } from '@/lib/useSound'
import { useScrollLock } from '@/lib/useScrollLock'
import { cn } from '@/lib/utils'
import { PATHOGENS_BY_VACCINE } from '@/three/pathogens'

// three.js is only downloaded when the 3D view is opened.
const PathogenStage = lazy(() => import('@/components/PathogenStage'))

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
export function PatientView({ results, lang, onLang, onClose }: {
  results: Assessment[]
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pv-title"
      lang={lang}
      className="patient-sheet fixed inset-0 z-50 overflow-auto bg-background"
    >
      <div className="mx-auto max-w-4xl px-5 py-6 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-center gap-3">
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

        <h1 id="pv-title" className="mt-8 text-4xl font-bold">
          {t('pv.title')}
        </h1>
        <p className="mt-2 text-xl text-muted-foreground">{t('pv.date', { d: date(REFERENCE_DATE) })}</p>
        <p className="mt-4 text-xl leading-relaxed">{t('pv.intro')}</p>

        <div className="mt-8 space-y-8">
          {(['today', 'doctor'] as const).map(g => {
            const items = by(g)
            if (!items.length) return null
            const s = SECTION[g]
            return (
              <section key={g}>
                <h2 className="flex items-center gap-3 text-2xl font-bold">
                  <s.Icon aria-hidden className="size-8 shrink-0" />
                  {t(s.title)}
                </h2>
                <ul className="mt-3 space-y-3">
                  {items.map(a => (
                    <li key={a.v} className={cn('flex flex-col-reverse gap-4 rounded-xl border-l-8 p-5 sm:flex-row sm:items-center', s.tone)}>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-2xl font-bold">{t(`vaccine.${a.v}`)}</h3>
                        <p className="mt-2 text-xl leading-relaxed text-foreground">{t(`explainer.${a.v}`)}</p>
                        <p className="mt-2 text-xl leading-relaxed font-bold text-foreground">{t(s.text!)}</p>
                        <Button
                          variant="outline"
                          size="lg"
                          className="mt-4"
                          onClick={e => {
                            opener.current = e.currentTarget
                            play('present')
                            setStageFor(a.v)
                          }}
                        >
                          <BoxIcon aria-hidden />
                          {t('pathogen3d.show')}
                        </Button>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        {PATHOGENS_BY_VACCINE[a.v].map(id => (
                          <PathogenPoster key={id} id={id} className="size-24" />
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}

          {(['missing', 'done'] as const).map(g => {
            const items = by(g)
            if (!items.length) return null
            const s = SECTION[g]
            return (
              <section key={g}>
                <h2 className="flex items-center gap-3 text-2xl font-bold">
                  <s.Icon aria-hidden className="size-8 shrink-0" />
                  {t(s.title)}
                </h2>
                {s.text && <p className="mt-2 text-xl leading-relaxed">{t(s.text)}</p>}
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {items.map(a => (
                    <li key={a.v} className="rounded-lg border bg-card px-4 py-3 text-xl">
                      <span className="font-bold">{t(`vaccine.${a.v}`)}</span>
                      {a.next && g === 'done' && (
                        <span className="block text-lg text-muted-foreground">{t('pv.next', { d: date(a.next) })}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>

        <p className="mt-10 border-t pt-4 text-lg text-muted-foreground">
          <i>{t('pv.general')}</i>
        </p>
        <p className="mt-2 flex items-center gap-2 text-lg text-muted-foreground">
          <LockIcon aria-hidden className="size-5 shrink-0" />
          {t('pv.privacy')}
        </p>
      </div>

      {stageFor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t(`vaccine.${stageFor}`)}
          className="fixed inset-0 z-[60] flex flex-col bg-background p-4 sm:p-8 print:hidden"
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
