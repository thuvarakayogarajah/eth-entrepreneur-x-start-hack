import { cn } from '@/lib/utils'
import type { Status } from '@/demo/engine'

const TONE: Record<Status, string> = {
  DUE: 'bg-status-due-bg text-status-due',
  NOT_DUE: 'bg-status-ok-bg text-status-ok',
  DOCTOR: 'bg-status-doc-bg text-status-doc',
  UNKNOWN: 'bg-status-unk-bg text-status-unk',
}

export function StatusBadge({ tone, children }: { tone: Status; children: React.ReactNode }) {
  return (
    <span className={cn('inline-block rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap', TONE[tone])}>{children}</span>
  )
}
