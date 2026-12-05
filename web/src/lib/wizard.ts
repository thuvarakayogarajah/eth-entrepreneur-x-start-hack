// The counter flow as steps: start screen, then person -> history -> (follow-up questions) -> overview.
// Results are only shown on the overview; every step stays reachable from the stepper.
export const STEPS = ['person', 'history', 'questions', 'overview'] as const
export type Step = (typeof STEPS)[number]
export type Screen = 'start' | Step

/** The follow-up step only appears when the engine still asks something (or while it is on screen). */
export function visibleSteps(hasQuestions: boolean, current: Screen): Step[] {
  return STEPS.filter(s => s !== 'questions' || hasQuestions || current === 'questions')
}

export function nextStep(current: Step, visible: readonly Step[]): Step {
  return visible[Math.min(visible.indexOf(current) + 1, visible.length - 1)]
}

export function prevStep(current: Step, visible: readonly Step[]): Screen {
  const i = visible.indexOf(current)
  return i <= 0 ? 'start' : visible[i - 1]
}

/** Only the person step can block: without a valid age there is nothing to assess. */
export const canContinue = (step: Step, o: { ageOk: boolean }) => step !== 'person' || o.ageOk
