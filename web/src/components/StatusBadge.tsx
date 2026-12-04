import { cn } from '@/lib/utils'
import { STATUS_STYLE } from '@/lib/status'
import type { Status } from '@/demo/engine'

export function StatusBadge({ tone, children }: { tone: Status; children: React.ReactNode }) {
  const { tone: cls, Icon } = STATUS_STYLE[tone]
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap', cls)}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {children}
    </span>
  )
}
