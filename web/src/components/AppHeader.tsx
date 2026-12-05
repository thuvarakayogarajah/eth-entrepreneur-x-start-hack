import { useState } from 'react'
import { GlobeIcon, MapPinIcon, MoonIcon, RotateCcwIcon, SunIcon, UserPlusIcon, Volume2Icon, VolumeXIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { BrandMark } from '@/components/BrandLogo'
import { CantonFlag } from '@/components/CantonPicker'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { languages } from '@/i18n'
import { applyTheme, currentTheme, nextTheme, writeThemePref, type Theme } from '@/lib/theme'
import { useSound } from '@/lib/useSound'
import { cn } from '@/lib/utils'

/** Spoken names for screen readers (the menu itself only shows the codes). */
const LANGUAGE_NAMES: Record<string, string> = { de: 'Deutsch', fr: 'Français', en: 'English', it: 'Italiano' }

export function LanguageSwitch({ value, onChange, label }: { value: string; onChange: (l: string) => void; label: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} title={label} className="h-10 gap-2 font-bold">
        <GlobeIcon aria-hidden className="size-4 opacity-70" />
        <SelectValue>{value.toUpperCase()}</SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" align="end" sideOffset={6} className="min-w-(--radix-select-trigger-width) rounded-xl p-1.5 shadow-lg">
        {languages.map(l => (
          <SelectItem
            key={l}
            value={l}
            lang={l}
            aria-label={LANGUAGE_NAMES[l]}
            className="justify-center rounded-lg px-3 py-2 text-base font-bold tracking-wide data-[state=checked]:bg-primary data-[state=checked]:focus:bg-primary/90 data-[state=checked]:text-primary-foreground! data-[state=checked]:**:text-primary-foreground! [&>span:first-child]:hidden"
          >
            {l.toUpperCase()}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function AppHeader({ canton, onPickCanton, onNewPatient, canUndo, onUndo, onHome, minimal = false }: {
  canton: string
  /** Start screen: it shows the canton itself and there is no person yet, so only the essentials here. */
  minimal?: boolean
  /** Back to the start screen (the patient's data stays). */
  onHome: () => void
  onPickCanton: () => void
  onNewPatient: () => void
  canUndo: boolean
  onUndo: () => void
}) {
  const { t, i18n } = useTranslation()
  const sound = useSound()
  const SoundIcon = sound.enabled ? Volume2Icon : VolumeXIcon
  const [theme, setTheme] = useState<Theme>(currentTheme)
  // The logo in the corner plays its idle animation while hovered or focused.
  const [logoActive, setLogoActive] = useState(false)
  // The icon shows what a click switches to.
  const ThemeIcon = theme === 'dark' ? SunIcon : MoonIcon
  const toggleTheme = () => {
    const next = nextTheme(theme)
    setTheme(next)
    writeThemePref(next)
    applyTheme(next)
  }
  return (
    <header className="sticky top-0 z-40 border-b border-white/50 bg-card print:hidden dark:border-white/10">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={onHome}
          onPointerEnter={() => setLogoActive(true)}
          onPointerLeave={() => setLogoActive(false)}
          onFocus={() => setLogoActive(true)}
          onBlur={() => setLogoActive(false)}
          aria-label={`${t('app.title')}: ${t('start.home')}`}
          className="mr-auto flex items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <BrandMark playing={logoActive} className="size-12 rounded-xl border" />
          <span className="text-xl leading-tight font-bold">
            <span className="font-brand tracking-wide uppercase">{t('app.title')}</span>
            <small className="block text-sm font-normal text-muted-foreground">{t('app.sub')}</small>
          </span>
        </button>

        {!minimal && (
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
        )}

        {canUndo ? (
          <Button variant="secondary" onClick={onUndo} aria-live="polite">
            <RotateCcwIcon aria-hidden />
            {t('app.cleared')} {t('app.undo')}
          </Button>
        ) : (
          !minimal && (
          <Button variant="outline" onClick={onNewPatient}>
            <UserPlusIcon aria-hidden />
            {t('app.newPatient')}
          </Button>
          )
        )}

        <LanguageSwitch value={i18n.language} onChange={l => i18n.changeLanguage(l)} label={t('app.language')} />

        {/* Sound and light / dark: icon only, top right corner. */}
        <Button
          variant="outline"
          size="icon"
          className="size-10"
          aria-pressed={sound.enabled}
          aria-label={t('app.sound')}
          title={t(sound.enabled ? 'app.soundOn' : 'app.soundOff')}
          onClick={() => sound.setEnabled(!sound.enabled)}
        >
          <SoundIcon aria-hidden />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="size-10"
          aria-label={t(theme === 'dark' ? 'theme.toLight' : 'theme.toDark')}
          title={t(theme === 'dark' ? 'theme.toLight' : 'theme.toDark')}
          onClick={toggleTheme}
        >
          <ThemeIcon aria-hidden />
        </Button>
      </div>
    </header>
  )
}
