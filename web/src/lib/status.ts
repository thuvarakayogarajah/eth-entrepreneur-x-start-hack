import { CalendarClockIcon, CircleCheckIcon, CircleHelpIcon, StethoscopeIcon, type LucideIcon } from 'lucide-react'

import type { Status } from '@/demo/engine'

/** Colour + icon per status, so the meaning never depends on colour alone. */
export const STATUS_STYLE: Record<Status, { tone: string; border: string; Icon: LucideIcon }> = {
  DUE: { tone: 'bg-status-due-bg text-status-due', border: 'border-status-due', Icon: CalendarClockIcon },
  NOT_DUE: { tone: 'bg-status-ok-bg text-status-ok', border: 'border-status-ok', Icon: CircleCheckIcon },
  DOCTOR: { tone: 'bg-status-doc-bg text-status-doc', border: 'border-status-doc', Icon: StethoscopeIcon },
  UNKNOWN: { tone: 'bg-status-unk-bg text-status-unk', border: 'border-status-unk', Icon: CircleHelpIcon },
}
