import { useState } from 'react'
import { MapPinIcon, MonitorIcon, MoonIcon, RotateCcwIcon, SunIcon, SyringeIcon, UserPlusIcon, Volume2Icon, VolumeXIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CantonFlag } from '@/components/CantonPicker'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { languages } from '@/i18n'
import { applyTheme, nextTheme, readThemePref, writeThemePref, type ThemePref } from '@/lib/theme'
import { useSound } from '@/lib/useSound'
import { cn } from '@/lib/utils'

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

export function AppHeader({ canton, onPickCanton, onNewPatient, canUndo, onUndo }: {
  canton: string
  onPickCanton: () => void
  onNewPatient: () => void
  canUndo: boolean
  onUndo: () => void
}) {
  const { t, i18n } = useTranslation()
  const sound = useSound()
  const SoundIcon = sound.enabled ? Volume2Icon : VolumeXIcon
  const [theme, setTheme] = useState<ThemePref>(readThemePref)
  const ThemeIcon = { system: MonitorIcon, light: SunIcon, dark: MoonIcon }[theme]
  const cycleTheme = () => {
    const next = nextTheme(theme)
    setTheme(next)
    writeThemePref(next)
    applyTheme(next)
  }
  return (
    <header className="border-b bg-card print:hidden">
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

        <Button
          variant="outline"
          className={cn('h-12 gap-2 px-3', !canton && 'border-status-unk bg-status-unk-bg text-status-unk')}
          aria-label={canton ? `${t('app.pharmacyCanton')} ${canton}. ${t('canton.change')}` : t('app.pickCanton')}
          onClick={onPickCanton}
        >
          {canton ? (
            <>
              <CantonFlag code={canton} className="h-8" />
              <span className="text-left leading-tight">
                <span className="block text-xs font-normal text-muted-foreground">{t('app.pharmacyCanton')}</span>
                <span className="block text-base font-bold">{canton}</span>
              </span>
            </>
          ) : (
            <>
              <MapPinIcon aria-hidden />
              {t('app.pickCanton')}
            </>
          )}
        </Button>

        <LanguageSwitch value={i18n.language} onChange={l => i18n.changeLanguage(l)} label={t('app.language')} />

        <Button variant="outline" aria-pressed={sound.enabled} onClick={() => sound.setEnabled(!sound.enabled)}>
          <SoundIcon aria-hidden />
          {t('app.sound')}
        </Button>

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

        {/* Theme, icon only, top right. Cycles automatic (device setting) -> light -> dark; the tooltip names the mode. */}
        <Button
          variant="outline"
          size="icon"
          className="size-10"
          aria-label={`${t('app.theme')}: ${t(`theme.${theme}`)}`}
          title={`${t('app.theme')}: ${t(`theme.${theme}`)}`}
          onClick={cycleTheme}
        >
          <ThemeIcon aria-hidden />
        </Button>
      </div>
    </header>
  )
}
