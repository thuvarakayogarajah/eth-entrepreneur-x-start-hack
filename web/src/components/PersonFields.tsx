import { CircleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CANTONS } from '@/demo/engine'
import type { PersonForm } from '@/lib/person'

export function Check({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="my-1 flex min-h-10 items-center gap-3">
      <Checkbox id={id} checked={checked} onCheckedChange={v => onChange(v === true)} />
      <Label htmlFor={id} className="text-base font-normal">
        {label}
      </Label>
    </div>
  )
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} className="flex items-center gap-1.5 text-sm font-bold text-status-due">
      <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
      {message}
    </p>
  )
}

/** Age, canton and risk flags, shared by the counter and booklet tabs. */
export function PersonFields({ idPrefix, value, onChange, errors = {}, children }: {
  idPrefix: string
  value: PersonForm
  onChange: (v: PersonForm) => void
  errors?: { age?: string; canton?: string }
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  const set = <K extends keyof PersonForm>(k: K, v: PersonForm[K]) => onChange({ ...value, [k]: v })
  return (
    <>
      <div className="mt-3 grid gap-1.5">
        <Label htmlFor={`${idPrefix}-age`}>{t('form.age')}</Label>
        <Input
          id={`${idPrefix}-age`}
          type="number"
          inputMode="numeric"
          min={1}
          max={120}
          className="w-28"
          value={value.age}
          aria-invalid={!!errors.age}
          aria-describedby={errors.age ? `${idPrefix}-age-error` : undefined}
          onChange={e => set('age', e.target.value)}
        />
        <FieldError id={`${idPrefix}-age-error`} message={errors.age} />
      </div>
      <div className="mt-3 grid gap-1.5">
        <Label htmlFor={`${idPrefix}-canton`}>{t('form.canton')}</Label>
        <Select value={value.canton} onValueChange={v => set('canton', v)}>
          <SelectTrigger
            id={`${idPrefix}-canton`}
            className="w-full"
            aria-invalid={!!errors.canton}
            aria-describedby={errors.canton ? `${idPrefix}-canton-error` : undefined}
          >
            <SelectValue placeholder={t('form.pickCanton')} />
          </SelectTrigger>
          <SelectContent>
            {CANTONS.map(c => (
              <SelectItem key={c.code} value={c.code}>
                {c.code} · {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError id={`${idPrefix}-canton-error`} message={errors.canton} />
      </div>
      {children}
      <fieldset className="mt-4 rounded-lg border px-3 pb-1">
        <legend className="px-1 text-sm font-bold">{t('form.risks')}</legend>
        <Check id={`${idPrefix}-preg`} label={t('form.pregnant')} checked={value.pregnant} onChange={v => set('pregnant', v)} />
        <Check id={`${idPrefix}-imm`} label={t('form.immuno')} checked={value.immunodeficient} onChange={v => set('immunodeficient', v)} />
        <Check id={`${idPrefix}-chr`} label={t('form.chronic')} checked={value.chronic} onChange={v => set('chronic', v)} />
      </fieldset>
    </>
  )
}
