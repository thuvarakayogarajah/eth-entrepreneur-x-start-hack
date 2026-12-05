// What a compact vaccine card shows. Everything else (all reasons, calculation, sources, last dose)
// appears only when the card is opened.
import type { Assessment, Msg } from '@/lib/rules'

export type CardSummary = {
  reason: Msg | null
  /**
   * May this pharmacy give it (cantonal permission, from the engine)? Shown on every card, separate from the
   * recommendation: "information missing" is about whether a dose is due, not about the canton. null: no canton.
   */
  pharmacy: boolean | null
  /** Show "not covered" (only when a source says so). */
  notCovered: boolean
  next: { from: string; to: string | null } | null
}

export function cardSummary(a: Assessment): CardSummary {
  return {
    reason: a.reasons[0] ?? null,
    pharmacy: a.pharmacy.ok,
    notCovered: !!a.coverage.source,
    next: a.next ? { from: a.next, to: a.latest } : null,
  }
}
