import { useTranslation } from 'react-i18next'

import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CANTONS } from '@/demo/engine'
import type { PersonForm } from '@/lib/person'

export function Check({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="my-2 flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={v => onChange(v === true)} />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  )
}

/** Age, canton and risk flags, shared by the counter and booklet tabs. */
export function PersonFields({ idPrefix, value, onChange, children }: {
  idPrefix: string
  value: PersonForm
  onChange: (v: PersonForm) => void
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  const set = <K extends keyof PersonForm>(k: K, v: PersonForm[K]) => onChange({ ...value, [k]: v })
  return (
    <>
      <div className="mt-3 grid gap-1.5">
        <Label htmlFor={`${idPrefix}-age`}>{t('form.age')}</Label>
        <Input id={`${idPrefix}-age`} type="number" min={1} max={120} value={value.age} onChange={e => set('age', e.target.value)} />
      </div>
      <div className="mt-3 grid gap-1.5">
        <Label htmlFor={`${idPrefix}-canton`}>{t('form.canton')}</Label>
        <Select value={value.canton} onValueChange={v => set('canton', v)}>
          <SelectTrigger id={`${idPrefix}-canton`} className="w-full">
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
      </div>
      {children}
      <Check id={`${idPrefix}-preg`} label={t('form.pregnant')} checked={value.pregnant} onChange={v => set('pregnant', v)} />
      <Check id={`${idPrefix}-imm`} label={t('form.immuno')} checked={value.immunodeficient} onChange={v => set('immunodeficient', v)} />
      <Check id={`${idPrefix}-chr`} label={t('form.chronic')} checked={value.chronic} onChange={v => set('chronic', v)} />
    </>
  )
}
