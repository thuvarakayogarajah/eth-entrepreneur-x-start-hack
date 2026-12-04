import { useEffect, useRef } from 'react'
import { MapPinIcon, XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { CANTONS } from '@/demo/engine'
import { CANTON_FLAGS } from '@/lib/cantonFlags'
import { useScrollLock } from '@/lib/useScrollLock'
import { cn } from '@/lib/utils'

export function CantonFlag({ code, className }: { code: string; className?: string }) {
  const src = CANTON_FLAGS[code]
  if (!src) return null
  return <img src={src} alt="" aria-hidden className={cn('h-8 w-auto object-contain', className)} />
}

/** Full grid of the 26 cantons as buttons (coat of arms + code + name). */
export function CantonPicker({ value, onPick, onClose }: { value: string; onPick: (c: string) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const grid = useRef<HTMLDivElement>(null)
  useScrollLock()

  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })
  useEffect(() => {
    const selected = grid.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    ;(selected ?? grid.current?.querySelector<HTMLButtonElement>('button'))?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/40 p-4 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="canton-picker-title"
        className="w-full max-w-4xl rounded-2xl bg-card p-5 shadow-xl sm:p-6"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="mr-auto">
            <h2 id="canton-picker-title" className="flex items-center gap-2 text-xl font-bold">
              <MapPinIcon aria-hidden className="size-5" />
              {t('canton.title')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('canton.hint')}</p>
          </div>
          {value && (
            <Button variant="ghost" size="icon" aria-label={t('history.close')} onClick={onClose}>
              <XIcon aria-hidden />
            </Button>
          )}
        </div>

        <div ref={grid} className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
          {CANTONS.map(c => {
            const on = c.code === value
            return (
              <button
                key={c.code}
                type="button"
                aria-pressed={on}
                aria-label={`${c.code} · ${c.name}`}
                title={c.name}
                onClick={() => onPick(c.code)}
                className={cn(
                  'flex flex-col items-center gap-1.5 rounded-xl border-2 px-2 py-3 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  on ? 'border-primary bg-accent' : 'border-transparent bg-muted/60 hover:border-border hover:bg-muted',
                )}
              >
                <CantonFlag code={c.code} className="h-12" />
                <span className="text-lg leading-none font-bold">{c.code}</span>
                <span className="w-full truncate text-center text-xs text-muted-foreground">{c.name}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
