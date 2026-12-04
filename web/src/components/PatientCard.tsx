import { BabyIcon, CircleAlertIcon, FileXIcon, HeartPulseIcon, ShieldAlertIcon, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ageError, type PatientState } from '@/lib/patient'
import { cn } from '@/lib/utils'

type Flag = 'pregnant' | 'immunodeficient' | 'chronic' | 'noRecord'

const FLAGS: { key: Flag; label: string; Icon: LucideIcon }[] = [
  { key: 'pregnant', label: 'patient.pregnant', Icon: BabyIcon },
  { key: 'immunodeficient', label: 'patient.immuno', Icon: ShieldAlertIcon },
  { key: 'chronic', label: 'patient.chronic', Icon: HeartPulseIcon },
  { key: 'noRecord', label: 'patient.noRecord', Icon: FileXIcon },
]

export function PatientCard({ value, onChange }: { value: PatientState; onChange: (patch: Partial<PatientState>) => void }) {
  const { t } = useTranslation()
  const error = value.age !== '' ? ageError(value.age) : null

  return (
    <Card>
      <CardContent>
        <h2 className="text-lg font-bold">{t('patient.title')}</h2>

        <label htmlFor="age" className="mt-3 block text-sm font-bold">
          {t('patient.age')}
        </label>
        <div className="mt-1.5 flex items-center gap-2">
          <Input
            id="age"
            type="number"
            inputMode="numeric"
            min={1}
            max={120}
            autoFocus
            className="h-14 w-28 text-2xl font-bold"
            value={value.age}
            aria-invalid={!!error}
            aria-describedby={error ? 'age-error' : undefined}
            onChange={e => onChange({ age: e.target.value })}
          />
          <span className="text-muted-foreground">{t('patient.years')}</span>
        </div>
        {error && (
          <p id="age-error" className="mt-1.5 flex items-center gap-1.5 text-sm font-bold text-destructive">
            <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
            {t(error)}
          </p>
        )}

        <fieldset className="mt-5">
          <legend className="text-sm font-bold">{t('patient.checks')}</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {FLAGS.map(({ key, label, Icon }) => {
              const on = value[key]
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange({ [key]: !on })}
                  className={cn(
                    'flex min-h-12 items-center gap-2 rounded-lg border-2 px-3 py-2 text-left text-sm font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                    on
                      ? 'border-status-doc bg-status-doc-bg text-status-doc'
                      : 'border-border bg-background text-foreground hover:bg-muted',
                  )}
                >
                  <Icon aria-hidden className="size-5 shrink-0" />
                  {t(label)}
                </button>
              )
            })}
          </div>
        </fieldset>
      </CardContent>
    </Card>
  )
}
