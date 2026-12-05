import { BookOpenIcon, CircleAlertIcon, FileXIcon, MinusIcon, PlusIcon, TriangleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { RiskQuestion } from '@/components/RiskQuestion'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PERSON_CHECKS, SITUATIONS, type RiskFlag } from '@/lib/rules'
import { ageError, ageOn, birthdateFits, type PatientState } from '@/lib/patient'
import { cn } from '@/lib/utils'

const MIN_AGE = 1
const MAX_AGE = 120
/** The slider covers the common range; older ages are typed or reached with +. */
const SLIDER_MAX = 100
/** Starting point for the slider and +/- when no age is entered yet. */
const DEFAULT_AGE = 50
/** Ages where pharmacy or vaccination rules change. */
const AGE_TICKS = [16, 25, 45, 65, 75]

export function PatientCard({ value, onChange, extraChecks = [] }: {
  value: PatientState
  onChange: (patch: Partial<PatientState>) => void
  /** Questions beyond the three checks that came up for this person (e.g. primary series), so answers stay editable. */
  extraChecks?: readonly RiskFlag[]
}) {
  const { t } = useTranslation()
  const error = value.age !== '' ? ageError(value.age) : null
  const current = Number(value.age)
  const sliderValue = value.age !== '' && Number.isFinite(current) ? Math.min(SLIDER_MAX, Math.max(MIN_AGE, current)) : DEFAULT_AGE
  const step = (d: number) => {
    const base = value.age !== '' && Number.isFinite(current) ? current : DEFAULT_AGE - d
    onChange({ age: String(Math.min(MAX_AGE, Math.max(MIN_AGE, Math.round(base) + d))) })
  }

  return (
    <Card>
      <CardContent>
        <h2 className="text-lg font-bold">{t('patient.title')}</h2>

        <label htmlFor="age" className="mt-3 block text-sm font-bold">
          {t('patient.age')}
        </label>
        <div className="mt-1.5 flex items-center gap-2">
          <Button variant="outline" className="size-14 shrink-0" aria-label={t('patient.decrease')} onClick={() => step(-1)}>
            <MinusIcon aria-hidden className="size-6" />
          </Button>
          <Input
            id="age"
            type="number"
            inputMode="numeric"
            min={MIN_AGE}
            max={MAX_AGE}
            autoFocus
            className="h-14 w-24 [appearance:textfield] text-center text-2xl font-bold [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            value={value.age}
            aria-invalid={!!error}
            aria-describedby={error ? 'age-error' : undefined}
            onChange={e => onChange({ age: e.target.value })}
          />
          <Button variant="outline" className="size-14 shrink-0" aria-label={t('patient.increase')} onClick={() => step(1)}>
            <PlusIcon aria-hidden className="size-6" />
          </Button>
          <span className="text-muted-foreground">{t('patient.years')}</span>
        </div>

        {/* Slider for quick coarse selection; ticks mark the ages where rules change. */}
        <div className="mt-3">
          <input
            type="range"
            min={MIN_AGE}
            max={SLIDER_MAX}
            value={sliderValue}
            aria-label={t('patient.age')}
            aria-valuetext={value.age ? `${value.age} ${t('patient.years')}` : undefined}
            onChange={e => onChange({ age: e.target.value })}
            className={cn('h-8 w-full cursor-pointer accent-primary', !value.age && 'opacity-60')}
          />
          <div aria-hidden className="relative h-5 text-xs text-muted-foreground">
            {AGE_TICKS.map(a => (
              <span
                key={a}
                className="absolute -translate-x-1/2 before:mx-auto before:mb-0.5 before:block before:h-1.5 before:w-px before:bg-muted-foreground"
                style={{ left: `calc(${((a - MIN_AGE) / (SLIDER_MAX - MIN_AGE)) * 100}% + ${8 - (((a - MIN_AGE) / (SLIDER_MAX - MIN_AGE)) * 16)}px)` }}
              >
                {a}
              </span>
            ))}
          </div>
        </div>
        {value.birthdate && (
          <BirthdateNote birthdate={value.birthdate} fits={birthdateFits(value)} onUseAge={a => onChange({ age: String(a) })} />
        )}
        {error && (
          <p id="age-error" className="mt-1.5 flex items-center gap-1.5 text-sm font-bold text-destructive">
            <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
            {t(error)}
          </p>
        )}

        <fieldset className="mt-5">
          <legend className="text-sm font-bold">{t('patient.checks')}</legend>
          <div className="mt-2 space-y-2">
            {[...PERSON_CHECKS, ...extraChecks].map(f => (
              <RiskQuestion key={f} idPrefix="pc" flag={f} value={value[f]} onChange={v => onChange({ [f]: v })} />
            ))}
            <button
              type="button"
              aria-pressed={value.noRecord}
              onClick={() => onChange({ noRecord: !value.noRecord })}
              className={cn(
                'flex min-h-12 w-full items-center gap-3 rounded-lg border-2 px-3 py-2 text-left font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                value.noRecord ? 'border-status-doc bg-status-doc-bg text-status-doc' : 'border-border bg-background hover:bg-muted',
              )}
            >
              <FileXIcon aria-hidden className="size-5 shrink-0" />
              {t('patient.noRecord')}
            </button>
          </div>
        </fieldset>

        {/* R6.1: situations outside the vaccination plan; the engine says pharmacy or doctor, with the passage. */}
        <fieldset className="mt-5">
          <legend className="text-sm font-bold">{t('patient.situations')}</legend>
          <p className="text-xs text-muted-foreground">{t('patient.situationsHint')}</p>
          <div className="mt-2 grid gap-2">
            {SITUATIONS.map(s => {
              const on = value.situations.includes(s)
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ situations: on ? value.situations.filter(x => x !== s) : [...value.situations, s] })}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 rounded-lg border-2 px-3 py-1.5 text-left text-sm font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                    on ? 'border-primary bg-primary/10' : 'border-border bg-background hover:bg-muted',
                  )}
                >
                  <TriangleAlertIcon aria-hidden className={cn('size-4 shrink-0', !on && 'text-muted-foreground')} />
                  {t(`situation.${s}`)}
                </button>
              )
            })}
          </div>
        </fieldset>
      </CardContent>
    </Card>
  )
}

/** The birth date from the checked booklet: used for the exact age at each dose, but only while it matches the age. */
function BirthdateNote({ birthdate, fits, onUseAge }: { birthdate: string; fits: boolean; onUseAge: (age: number) => void }) {
  const { t } = useTranslation()
  const [y, m, d] = birthdate.split('-')
  const age = ageOn(birthdate)
  return fits ? (
    <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
      <BookOpenIcon aria-hidden className="size-4 shrink-0" />
      {t('patient.birthdate', { d: `${d}.${m}.${y}` })}
    </p>
  ) : (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-status-doc">
      <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
      {t('patient.birthdateMismatch', { d: `${d}.${m}.${y}`, a: age })}
      <Button size="sm" variant="outline" onClick={() => onUseAge(age)}>
        {t('patient.useAge', { a: age })}
      </Button>
    </div>
  )
}
