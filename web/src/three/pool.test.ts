import { expect, test } from 'vitest'

import { createStagePool, type PooledStage } from './pool'

function fake() {
  let made = 0
  const log: string[] = []
  const make = (): PooledStage => {
    const id = ++made
    const s: PooledStage = {
      lost: false,
      clear: () => log.push(`clear ${id}`),
      detach: () => log.push(`detach ${id}`),
      dispose: () => log.push(`dispose ${id}`),
    }
    ;(s as PooledStage & { id: number }).id = id
    return s
  }
  return { make, log, made: () => made }
}

test('a released stage is reused instead of creating a new WebGL context', () => {
  const f = fake()
  const pool = createStagePool(f.make, 3)
  const a = pool.acquire()
  pool.release(a)
  expect(pool.acquire()).toBe(a)
  expect(f.made()).toBe(1)
  expect(f.log).toEqual(['clear 1', 'detach 1'])
})

test('never more than `max` live stages', () => {
  const f = fake()
  const pool = createStagePool(f.make, 2)
  pool.acquire()
  pool.acquire()
  expect(() => pool.acquire()).toThrow()
})

test('a stage whose context was lost is disposed, not reused', () => {
  const f = fake()
  const pool = createStagePool(f.make, 2)
  const a = pool.acquire()
  a.lost = true
  pool.release(a)
  expect(f.log).toContain('dispose 1')
  expect(pool.acquire()).not.toBe(a)
  expect(f.made()).toBe(2)
})
