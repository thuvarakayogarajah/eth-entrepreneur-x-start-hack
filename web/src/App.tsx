import { useEffect, useRef, useState } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, LockIcon, MessageCircleQuestionIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { AppHeader } from '@/components/AppHeader'
import { Backdrop } from '@/components/Backdrop'
import { CantonPicker } from '@/components/CantonPicker'
import { HistoryCard } from '@/components/HistoryCard'
import { PatientCard } from '@/components/PatientCard'
import { PatientView } from '@/components/PatientView'
import { ResultsPanel } from '@/components/ResultsPanel'
import { RiskQuestion } from '@/components/RiskQuestion'
import { StartScreen } from '@/components/StartScreen'
import { Stepper } from '@/components/Stepper'
import { Button } from '@/components/ui/button'
import { PERSON_CHECKS, REFERENCE_DATE, RISK_FLAGS, type Vaccine } from '@/lib/rules'
import { formatDate } from '@/lib/messages'
import { EMPTY_RECORD, noneOf, VACCINATED } from '@/lib/history'
import { needsHistory } from '@/lib/historyRows'
import { EMPTY_PATIENT, ageError, toRequest, type PatientState } from '@/lib/patient'
import { rose } from '@/lib/soundEvents'
import { useAssessment } from '@/lib/useAssessment'
import { cn } from '@/lib/utils'
import { useSound } from '@/lib/useSound'
import { canContinue, nextStep, prevStep, visibleSteps, type Screen } from '@/lib/wizard'

const RULES_VERSION = 'DEMO 0.3'
const CANTON_KEY = 'vaccnav.pharmacyCanton'
const UNDO_MS = 8000

// The pharmacy's canton is a device setting, not patient data, so it may be remembered.
function loadCanton() {
  try {
    return localStorage.getItem(CANTON_KEY) ?? ''
  } catch {
    return ''
  }
}

function App() {
  const { t, i18n } = useTranslation()
  const [canton, setCanton] = useState(loadCanton)
  // Patient data lives in memory only and is never persisted or sent.
  const [patient, setPatient] = useState<PatientState>(EMPTY_PATIENT)
  // Vaccine whose last-dose date to focus in the history (k changes on every request, so it refocuses).
  const [focus, setFocus] = useState<{ v: Vaccine; k: number } | null>(null)
  const [patientView, setPatientView] = useState(false)
  // First visit on this device: ask for the pharmacy's canton straight away.
  const [pickerOpen, setPickerOpen] = useState(() => !canton)
  const [patientLang, setPatientLang] = useState(i18n.language)
  const [undo, setUndo] = useState<{ patient: PatientState; screen: Screen } | null>(null)
  // Start screen, then one step at a time; results only on the overview.
  const [screen, setScreen] = useState<Screen>('start')
  const { play } = useSound()
  // Changes with every patient switch, so per-patient UI state (booklet upload messages, a running read) starts fresh.
  const [session, setSession] = useState(0)
  const undoTimer = useRef<number | undefined>(undefined)

  const update = (patch: Partial<PatientState>) => setPatient(p => ({ ...p, ...patch }))

  function chooseCanton(c: string) {
    setCanton(c)
    try {
      localStorage.setItem(CANTON_KEY, c)
    } catch {
      // Storage unavailable: the canton is simply asked again next time.
    }
  }

  function newPatient() {
    play('clear')
    window.clearTimeout(undoTimer.current)
    const previous = patient
    setUndo({ patient: previous, screen })
    setPatient(EMPTY_PATIENT)
    setSession(n => n + 1)
    setPatientView(false)
    setScreen('start')
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS)
  }

  function undoNewPatient() {
    play('undo')
    window.clearTimeout(undoTimer.current)
    if (undo) {
      setPatient(undo.patient)
      setScreen(undo.screen)
    }
    setSession(n => n + 1)
    setUndo(null)
  }

  useEffect(() => () => window.clearTimeout(undoTimer.current), [])

  function addDose(v: Vaccine) {
    const rec = patient.history[v]
    if (!rec || !rec.count) update({ history: { ...patient.history, [v]: { ...VACCINATED } } })
    // The overview shows the missing history inline, so the field is right there.
    setFocus(f => ({ v, k: (f?.k ?? 0) + 1 }))
  }

  function setNone(v: Vaccine, none: boolean) {
    update({ history: { ...patient.history, [v]: { ...EMPTY_RECORD, count: none ? 0 : null } } })
  }

  function loadExample() {
    play('confirm')
    update({
      age: '68',
      pregnant: false,
      immunodeficient: false,
      chronic: false,
      dtpPrimary: true,
      noRecord: false,
      history: {
        dtp_booster: { last: '2014-05-10', count: 1, first: '' },
        tbe: { last: '2019-03-02', count: 3, first: '' },
        influenza: { last: '2025-10-20', count: 1, first: '' },
      },
    })
    if (!canton) chooseCanton('ZH')
    setScreen('overview')
  }

  const ready = ageError(patient.age) === null
  const request = ready ? JSON.stringify(toRequest(patient, canton)) : null
  const assessment = useAssessment(request)
  const results = ready ? (assessment.data?.results ?? []) : []
  const questions = ready ? (assessment.data?.questions ?? []) : []
  const stops = ready ? (assessment.data?.stops ?? []) : []
  const situations = ready ? (assessment.data?.situations ?? []) : []
  const notes = ready ? (assessment.data?.notes ?? []) : []
  // The engine becoming unreachable sounds once, on the change. Results and follow-up questions never sound:
  // questions appear while facts are typed, and nothing plays while typing.
  const hadError = useRef(false)
  const engineDown = ready && !!assessment.error
  useEffect(() => {
    if (rose(hadError.current, engineDown)) play('error')
    hadError.current = engineDown
  })
  const steps = visibleSteps(questions.length > 0, screen)
  const step = screen === 'start' ? null : screen
  const go = (to: Screen) => {
    setScreen(to)
    window.scrollTo({ top: 0 })
  }
  // Move focus to the new step's heading, so keyboard and screen-reader users start at the top of it.
  useEffect(() => {
    document.getElementById(screen === 'start' ? 'start-title' : 'step-title')?.focus({ preventScroll: true })
  }, [screen])

  // Extra questions (primary series) appear on the card once asked, so an answer can be changed later.
  const extraChecks = RISK_FLAGS.filter(f => !(PERSON_CHECKS as readonly string[]).includes(f) && (questions.includes(f) || patient[f] !== null))

  return (
    <div className="min-h-svh">
      <Backdrop />
      <AppHeader canton={canton} onPickCanton={() => setPickerOpen(true)} onNewPatient={newPatient} canUndo={!!undo} onUndo={undoNewPatient} onHome={() => go('start')} minimal={step === null} />

      {step === null ? (
        <main className="print:hidden">
          <StartScreen canton={canton} onPickCanton={() => setPickerOpen(true)} onStart={() => {
            play('confirm')
            go('person')
          }} onExample={loadExample} />
        </main>
      ) : (
        <main className={cn('mx-auto px-4 py-6 sm:px-6 print:hidden', { person: 'max-w-4xl', history: 'max-w-6xl', questions: 'max-w-3xl', overview: 'max-w-7xl' }[step])}>
          <Stepper steps={steps} current={step} onGo={go} />
          <h1 id="step-title" tabIndex={-1} className="sr-only">
            {t(`steps.${step}`)}
          </h1>

          <div className="mt-6">
            {step === 'person' && <PatientCard value={patient} onChange={update} extraChecks={extraChecks} />}
            {step === 'history' && (
              <HistoryCard key={session} value={patient} onChange={update} focus={focus} />
            )}
            {step === 'questions' && (
              <section aria-labelledby="questions-title" className="rounded-xl border bg-card p-5">
                <h3 id="questions-title" className="flex items-center gap-2 text-lg font-bold">
                  <MessageCircleQuestionIcon aria-hidden className="size-6 shrink-0" />
                  {t('results.questions')}
                </h3>
                {questions.length > 0 ? (
                  <>
                    <p className="mb-3 text-sm text-muted-foreground">{t('results.questionsHint')}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {questions.map(f => (
                        <RiskQuestion key={f} idPrefix="wq" flag={f} value={patient[f]} onChange={v => update({ [f]: v })} />
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-muted-foreground">{t('nav.noQuestions')}</p>
                )}
              </section>
            )}
            {step === 'overview' && (
              <ResultsPanel
                error={assessment.error}
                results={results}
                questions={questions}
                answers={patient}
                onAnswer={(f, v) => update({ [f]: v })}
                stops={stops}
                situations={situations}
                notes={notes}
                canton={canton}
                ready={ready}
                none={noneOf(patient.history)}
                onAddDose={addDose}
                onNone={setNone}
                history={patient.history}
                onHistory={h => update({ history: h })}
                historyNeeded={results.filter(needsHistory).map(r => r.v)}
                focus={focus}
                onPickCanton={() => setPickerOpen(true)}
                onShowPatient={() => {
                  setPatientLang(i18n.language)
                  setPatientView(true)
                }}
              />
            )}
          </div>

          {step !== 'overview' && (
            <div className="glass sticky bottom-4 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-white/70 bg-card p-3 dark:border-white/10">
              <Button variant="outline" size="lg" onClick={() => go(prevStep(step, steps))}>
                <ArrowLeftIcon aria-hidden />
                {t('nav.back')}
              </Button>
              {!canContinue(step, { ageOk: ready }) && <span className="text-sm text-muted-foreground">{t('nav.ageFirst')}</span>}
              <Button size="lg" className="ml-auto" disabled={!canContinue(step, { ageOk: ready })} onClick={() => go(nextStep(step, steps))}>
                {t(nextStep(step, steps) === 'overview' ? 'nav.toOverview' : 'nav.next')}
                <ArrowRightIcon aria-hidden />
              </Button>
            </div>
          )}
        </main>
      )}

      {/* The start screen has its own privacy line. */}
      <footer className={cn('mx-auto max-w-7xl items-center gap-2 px-4 pb-7 text-sm text-muted-foreground sm:px-6 print:hidden', step === null ? 'hidden' : 'flex')}>
        <LockIcon aria-hidden className="size-4 shrink-0" />
        {t('app.footer', { d: formatDate(REFERENCE_DATE, i18n.language), v: RULES_VERSION })}
      </footer>

      {pickerOpen && (
        <CantonPicker
          value={canton}
          onPick={c => {
            play('confirm')
            chooseCanton(c)
            setPickerOpen(false)
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {patientView && ready && (
        <PatientView results={results} notes={notes} person={patient} canton={canton} rulesVersion={RULES_VERSION} lang={patientLang} onLang={setPatientLang} onClose={() => {
            play('dismiss')
            setPatientView(false)
          }} />
      )}
    </div>
  )
}

export default App
