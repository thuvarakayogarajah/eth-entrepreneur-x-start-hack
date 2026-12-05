import { CheckIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { Screen, Step } from '@/lib/wizard'
import { cn } from '@/lib/utils'

/** Numbered steps; each one can be opened directly (to change a fact and come back to the overview). */
export function Stepper({ steps, current, onGo }: { steps: Step[]; current: Screen; onGo: (s: Step) => void }) {
  const { t } = useTranslation()
  const at = steps.indexOf(current as Step)
  return (
    <nav aria-label={t('steps.label')} className="flex justify-center">
      <ol className="flex flex-wrap items-center justify-center gap-x-2 gap-y-2 rounded-full border border-white/70 bg-card p-1.5 dark:border-white/10">
        {steps.map((s, i) => {
          const isCurrent = s === current
          const done = at > i
          return (
            <li key={s} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden className={cn('h-0.5 w-6 rounded-full sm:w-10', done || isCurrent ? 'bg-primary' : 'bg-border')} />}
              <button
                type="button"
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => onGo(s)}
                className={cn(
                  'flex min-h-10 items-center gap-2 rounded-full border-2 py-1 pr-4 pl-1 text-sm font-bold transition outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  isCurrent ? 'border-transparent bg-[linear-gradient(135deg,var(--primary),var(--primary-2))] text-primary-foreground shadow-[0_8px_20px_-10px_var(--primary)]' : done ? 'border-primary/40 text-foreground hover:bg-white/60 dark:hover:bg-white/10' : 'border-transparent text-muted-foreground hover:bg-white/60 dark:hover:bg-white/10',
                )}
              >
                <span
                  className={cn(
                    'grid size-7 place-items-center rounded-full text-sm',
                    isCurrent ? 'bg-primary-foreground text-primary' : done ? 'bg-primary text-primary-foreground' : 'bg-muted',
                  )}
                >
                  {done ? <CheckIcon aria-hidden className="size-4" /> : i + 1}
                </span>
                {t(`steps.${s}`)}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
