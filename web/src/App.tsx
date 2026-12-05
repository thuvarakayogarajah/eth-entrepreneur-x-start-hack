import { useEffect, useRef, useState } from 'react'
import { FlaskConicalIcon, LockIcon, TriangleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { AppHeader } from '@/components/AppHeader'
import { CantonPicker } from '@/components/CantonPicker'
import { HistoryCard } from '@/components/HistoryCard'
import { PatientCard } from '@/components/PatientCard'
import { PatientView } from '@/components/PatientView'
import { ResultsPanel } from '@/components/ResultsPanel'
import { Button } from '@/components/ui/button'
import { PERSON_CHECKS, REFERENCE_DATE, RISK_FLAGS, type Vaccine } from '@/lib/rules'
import { formatDate } from '@/lib/messages'
import { EMPTY_PATIENT, ageError, newEntryId, toRequest, type PatientState } from '@/lib/patient'
import { rose } from '@/lib/soundEvents'
import { useAssessment } from '@/lib/useAssessment'
import { useSound } from '@/lib/useSound'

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
  const [focusId, setFocusId] = useState<number | null>(null)
  const [patientView, setPatientView] = useState(false)
  // First visit on this device: ask for the pharmacy's canton straight away.
  const [pickerOpen, setPickerOpen] = useState(() => !canton)
  const [patientLang, setPatientLang] = useState(i18n.language)
  const [undo, setUndo] = useState<PatientState | null>(null)
  const { play } = useSound()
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
    setUndo(previous)
    setPatient(EMPTY_PATIENT)
    setPatientView(false)
    document.getElementById('age')?.focus()
    undoTimer.current = window.setTimeout(() => {
      if (previous.photo) URL.revokeObjectURL(previous.photo.url)
      setUndo(null)
    }, UNDO_MS)
  }

  function undoNewPatient() {
    play('undo')
    window.clearTimeout(undoTimer.current)
    if (undo) setPatient(undo)
    setUndo(null)
  }

  useEffect(() => () => window.clearTimeout(undoTimer.current), [])

  function addDose(v: Vaccine) {
    const id = newEntryId()
    update({ entries: [...patient.entries, { id, v, d: '', n: null }], none: patient.none.filter(x => x !== v) })
    setFocusId(id)
  }

  function setNone(v: Vaccine, none: boolean) {
    update({ none: none ? [...patient.none, v] : patient.none.filter(x => x !== v) })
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
      none: [],
      entries: [
        { id: newEntryId(), v: 'dtp_booster', d: '2014-05-10', n: null },
        { id: newEntryId(), v: 'tbe', d: '2019-03-02', n: 3 },
        { id: newEntryId(), v: 'influenza', d: '2025-10-20', n: null },
      ],
    })
    if (!canton) chooseCanton('ZH')
  }

  const ready = ageError(patient.age) === null
  const request = ready ? JSON.stringify(toRequest(patient, canton)) : null
  const assessment = useAssessment(request)
  const results = ready ? (assessment.data?.results ?? []) : []
  const questions = ready ? (assessment.data?.questions ?? []) : []
  const stops = ready ? (assessment.data?.stops ?? []) : []
  // The engine becoming unreachable sounds once, on the change. Results and follow-up questions never sound:
  // questions appear while facts are typed, and nothing plays while typing.
  const hadError = useRef(false)
  const engineDown = ready && !!assessment.error
  useEffect(() => {
    if (rose(hadError.current, engineDown)) play('error')
    hadError.current = engineDown
  })
  // Extra questions (primary series) appear on the card once asked, so an answer can be changed later.
  const extraChecks = RISK_FLAGS.filter(f => !(PERSON_CHECKS as readonly string[]).includes(f) && (questions.includes(f) || patient[f] !== null))

  return (
    <div className="min-h-svh bg-background">
      <AppHeader canton={canton} onPickCanton={() => setPickerOpen(true)} onNewPatient={newPatient} canUndo={!!undo} onUndo={undoNewPatient} />

      <div role="note" className="border-b bg-status-doc-bg text-sm text-status-doc">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 sm:px-6">
          <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />
          <span className="mr-auto">{t('app.demo')}</span>
          <Button variant="ghost" size="sm" className="text-status-doc" onClick={loadExample}>
            <FlaskConicalIcon aria-hidden />
            {t('app.loadExample')}
          </Button>
        </div>
      </div>

      <main className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div className="space-y-5">
          <PatientCard value={patient} onChange={update} extraChecks={extraChecks} />
          <HistoryCard value={patient} onChange={update} focusId={focusId} missing={results.filter(r => r.label === 'missing').map(r => r.v)} />
        </div>
        <ResultsPanel
          error={assessment.error}
          results={results}
          questions={questions}
          answers={patient}
          onAnswer={(f, v) => update({ [f]: v })}
          stops={stops}
          canton={canton}
          ready={ready}
          none={patient.none}
          onAddDose={addDose}
          onNone={setNone}
          onPickCanton={() => setPickerOpen(true)}
          onShowPatient={() => {
            setPatientLang(i18n.language)
            setPatientView(true)
          }}
        />
      </main>

      <footer className="mx-auto flex max-w-7xl items-center gap-2 px-4 pb-7 text-sm text-muted-foreground sm:px-6">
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
        <PatientView results={results} lang={patientLang} onLang={setPatientLang} onClose={() => {
            play('dismiss')
            setPatientView(false)
          }} />
      )}
    </div>
  )
}

export default App
