import { ArrowRightIcon, FlaskConicalIcon, LockIcon, MapPinIcon, TriangleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { BrandIntro } from '@/components/BrandLogo'
import { CantonFlag } from '@/components/CantonPicker'
import { Button } from '@/components/ui/button'

/** First screen: what the tool is, the pharmacy's canton, and Start. Nothing about a patient yet. */
export function StartScreen({ canton, onPickCanton, onStart, onExample }: {
  canton: string
  onPickCanton: () => void
  onStart: () => void
  onExample: () => void
}) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="start-title" className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      {/* One frosted panel in front of the gradient and the counter icons. */}
      <div className="flex flex-col items-center rounded-[2rem] border border-white/70 bg-card px-6 py-10 text-center sm:px-12 sm:py-12 dark:border-white/10">
      <div className="relative">
        <span aria-hidden className="absolute -inset-6 rounded-full bg-[radial-gradient(closest-side,var(--primary),transparent)] opacity-30 blur-2xl" />
        <BrandIntro className="relative size-56 rounded-3xl border border-white/60 shadow-xl sm:size-64 dark:border-white/10" />
      </div>
      <h1 id="start-title" tabIndex={-1} className="brand-reveal text-gradient mt-6 font-brand text-4xl font-bold tracking-wide uppercase outline-none sm:text-5xl">
        {t('app.title')}
      </h1>
      <p className="mt-2 text-lg font-bold text-muted-foreground">{t('app.sub')}</p>
      <p className="mt-5 text-lg leading-relaxed">{t('start.description')}</p>

      <Button variant="outline" className="mt-8 h-14 gap-3 px-4 text-base" onClick={onPickCanton}>
        {canton ? (
          <>
            <CantonFlag code={canton} className="h-9" />
            <span className="text-left leading-tight">
              <span className="block text-xs font-normal text-muted-foreground">{t('app.pharmacyCanton')}</span>
              <span className="block font-bold">{canton}</span>
            </span>
            <span className="ml-2 text-sm font-normal text-muted-foreground">{t('canton.change')}</span>
          </>
        ) : (
          <>
            <MapPinIcon aria-hidden />
            {t('app.pickCanton')}
          </>
        )}
      </Button>

      <Button size="lg" className="mt-6 h-16 w-full max-w-xs gap-3 rounded-2xl text-xl" onClick={canton ? onStart : onPickCanton}>
        {t('start.button')}
        <ArrowRightIcon aria-hidden className="size-6" />
      </Button>
      {!canton && <p className="mt-2 text-sm text-muted-foreground">{t('start.cantonFirst')}</p>}

      <Button variant="ghost" className="mt-3 text-muted-foreground" onClick={onExample}>
        <FlaskConicalIcon aria-hidden />
        {t('app.loadExample')}
      </Button>

      <p className="mt-10 flex items-start gap-2 text-left text-sm text-status-doc">
        <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        {t('app.demo')}
      </p>
      <p className="mt-2 flex items-start gap-2 text-left text-sm text-muted-foreground">
        <LockIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        {t('start.privacy')}
      </p>
      </div>
    </section>
  )
}
