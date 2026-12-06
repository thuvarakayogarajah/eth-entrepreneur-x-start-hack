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
  /**
   * A doctor must decide for this person (pregnancy, immunodeficiency, no record: the engine's DOCTOR result).
   * The cantonal permission then does not apply yet, so the card must not say "can be given here".
   */
  doctorForPerson: boolean
  /** Show "not covered" (only when a source says so: the engine sends a *NotCovered key with its passage). */
  notCovered: boolean
  next: { from: string; to: string | null } | null
}

export function cardSummary(a: Assessment): CardSummary {
  return {
    reason: a.reasons[0] ?? null,
    pharmacy: a.label === 'DOCTOR' ? false : a.pharmacy.ok,
    doctorForPerson: a.label === 'DOCTOR',
    notCovered: !!a.coverage.source && a.coverage.key.endsWith('NotCovered'),
    next: a.next ? { from: a.next, to: a.latest } : null,
  }
}
