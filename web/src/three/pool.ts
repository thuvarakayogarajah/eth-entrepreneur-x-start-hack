// Keeps 3D stages (WebGL context + compiled shaders + lighting) alive between uses, so hovering the next card
// reuses a warm stage instead of building a new one. Browsers allow only a few live contexts: hence `max`.
export type PooledStage = { lost: boolean; clear(): void; detach(): void; dispose(): void }

export function createStagePool<S extends PooledStage>(make: () => S, max: number) {
  const idle: S[] = []
  let live = 0
  return {
    acquire(): S {
      const s = idle.pop()
      if (s) return s
      if (live >= max) throw new Error('No free 3D stage')
      const made = make()
      live++
      return made
    },
    release(s: S) {
      s.clear()
      s.detach()
      if (s.lost) {
        s.dispose()
        live--
      } else idle.push(s)
    },
  }
}
