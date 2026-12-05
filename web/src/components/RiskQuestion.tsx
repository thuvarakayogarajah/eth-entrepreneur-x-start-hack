import { ActivityIcon, BabyIcon, HeartPulseIcon, ShieldAlertIcon, SyringeIcon, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { RiskFlag } from '@/lib/rules'
import { useSound } from '@/lib/useSound'
import { cn } from '@/lib/utils'

const RISK_META: Record<RiskFlag, { label: string; Icon: LucideIcon }> = {
  pregnant: { label: 'patient.pregnant', Icon: BabyIcon },
  immunodeficient: { label: 'patient.immuno', Icon: ShieldAlertIcon },
  chronic: { label: 'patient.chronic', Icon: HeartPulseIcon },
  dtpPrimary: { label: 'patient.dtpPrimary', Icon: SyringeIcon },
  autoimmune: { label: 'patient.autoimmune', Icon: ActivityIcon },
}

/** One risk check with explicit Yes / No. Unanswered stays visibly "not asked"; pressing an answer again clears it. */
export function RiskQuestion({ flag, value, onChange, idPrefix }: {
  flag: RiskFlag
  value: boolean | null
  onChange: (v: boolean | null) => void
  idPrefix: string
}) {
  const { label, Icon } = RISK_META[flag]
  return <YesNoQuestion id={`${idPrefix}-${flag}`} label={label} Icon={Icon} value={value} onChange={onChange} caution={true} />
}

/**
 * A yes / no question. `caution` is the answer that calls for care (shown in the doctor colour): "yes" for a risk,
 * "no" for "vaccination record present?".
 */
export function YesNoQuestion({ id, label, Icon, value, onChange, caution }: {
  id: string
  label: string
  Icon: LucideIcon
  value: boolean | null
  onChange: (v: boolean | null) => void
  caution: boolean
}) {
  const { t } = useTranslation()
  const { play } = useSound()
  const option = (answer: boolean) => {
    const on = value === answer
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => {
          play(on ? 'tap-off' : 'tap')
          onChange(on ? null : answer)
        }}
        className={cn(
          'min-h-11 min-w-14 rounded-md px-3 text-sm font-bold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
          on
            ? answer === caution
              ? 'bg-status-doc text-white dark:text-black'
              : 'bg-primary text-primary-foreground'
            : 'text-foreground hover:bg-muted',
        )}
      >
        {t(answer ? 'patient.yes' : 'patient.no')}
      </button>
    )
  }
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-lg border-2 py-1.5 pr-1.5 pl-3',
        value === null ? 'border-dashed border-status-unk' : value === caution ? 'border-status-doc bg-status-doc-bg' : 'border-border',
      )}
    >
      <Icon aria-hidden className="size-5 shrink-0" />
      <span id={id} className="mr-auto font-bold">
        {t(label)}
        {value === null && <span className="block text-xs font-normal text-muted-foreground">{t('patient.notAsked')}</span>}
      </span>
      <div role="group" aria-labelledby={id} className="flex gap-1 rounded-lg border bg-background p-0.5">
        {option(true)}
        {option(false)}
      </div>
    </div>
  )
}
