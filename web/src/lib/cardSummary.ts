// What a compact vaccine card shows. Everything else (all reasons, calculation, sources, last dose)
// appears only when the card is opened.
import type { Assessment, Msg } from '@/lib/rules'

export type CardSummary = {
  reason: Msg | null
  /** Show "can be given here / doctor needed" (only when something is to be given). */
  pharmacy: boolean
  /** Show "not covered" (only when a source says so). */
  notCovered: boolean
  next: { from: string; to: string | null } | null
}

export function cardSummary(a: Assessment): CardSummary {
  return {
    reason: a.reasons[0] ?? null,
    pharmacy: a.actionable,
    notCovered: !!a.coverage.source,
    next: a.next ? { from: a.next, to: a.latest } : null,
  }
}
