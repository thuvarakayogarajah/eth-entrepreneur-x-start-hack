import { MapPinIcon, RotateCcwIcon, SyringeIcon, UserPlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { CANTONS } from '@/demo/engine'
import { languages } from '@/i18n'

export function LanguageSwitch({ value, onChange, label }: { value: string; onChange: (l: string) => void; label: string }) {
  return (
    <ToggleGroup type="single" variant="outline" aria-label={label} value={value} onValueChange={l => l && onChange(l)}>
      {languages.map(l => (
        <ToggleGroupItem
          key={l}
          value={l}
          lang={l}
          className="font-bold data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
        >
          {l.toUpperCase()}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

export function AppHeader({ canton, onCanton, onNewPatient, canUndo, onUndo }: {
  canton: string
  onCanton: (c: string) => void
  onNewPatient: () => void
  canUndo: boolean
  onUndo: () => void
}) {
  const { t, i18n } = useTranslation()
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
        <div className="mr-auto flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground">
            <SyringeIcon aria-hidden className="size-6" />
          </span>
          <h1 className="text-xl leading-tight font-bold">
            {t('app.title')}
            <small className="block text-sm font-normal text-muted-foreground">{t('app.sub')}</small>
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="pharmacy-canton" className="flex items-center gap-1.5 text-sm font-bold whitespace-nowrap">
            <MapPinIcon aria-hidden className="size-4" />
            {t('app.pharmacyCanton')}
          </label>
          <Select value={canton} onValueChange={onCanton}>
            <SelectTrigger id="pharmacy-canton" className="w-44" aria-invalid={!canton || undefined}>
              <SelectValue placeholder={t('app.pickCanton')} />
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

        <LanguageSwitch value={i18n.language} onChange={l => i18n.changeLanguage(l)} label={t('app.language')} />

        {canUndo ? (
          <Button variant="secondary" onClick={onUndo} aria-live="polite">
            <RotateCcwIcon aria-hidden />
            {t('app.cleared')} {t('app.undo')}
          </Button>
        ) : (
          <Button variant="outline" onClick={onNewPatient}>
            <UserPlusIcon aria-hidden />
            {t('app.newPatient')}
          </Button>
        )}
      </div>
    </header>
  )
}
