import { expect, test } from 'vitest'

import { canContinue, nextStep, prevStep, visibleSteps } from './wizard'

test('steps: person, history, follow-up questions only when the engine asks, overview last', () => {
  expect(visibleSteps(false, 'person')).toEqual(['person', 'history', 'overview'])
  expect(visibleSteps(true, 'person')).toEqual(['person', 'history', 'questions', 'overview'])
})

test('the questions step stays while it is shown, even after the last question is answered', () => {
  expect(visibleSteps(false, 'questions')).toEqual(['person', 'history', 'questions', 'overview'])
})

test('next and back move along the visible steps; back from the first step goes to the start screen', () => {
  const s = visibleSteps(true, 'person')
  expect(nextStep('person', s)).toBe('history')
  expect(nextStep('history', s)).toBe('questions')
  expect(nextStep('history', visibleSteps(false, 'history'))).toBe('overview')
  expect(nextStep('overview', s)).toBe('overview')
  expect(prevStep('questions', s)).toBe('history')
  expect(prevStep('person', s)).toBe('start')
})

test('the person step needs a valid age before going on; the others never block', () => {
  expect(canContinue('person', { ageOk: false })).toBe(false)
  expect(canContinue('person', { ageOk: true })).toBe(true)
  expect(canContinue('history', { ageOk: false })).toBe(true)
})
