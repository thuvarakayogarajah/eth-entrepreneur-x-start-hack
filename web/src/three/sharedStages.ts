// The app's 3D stages: at most 3 WebGL contexts (patient view, an opened card, a hovered card), reused.
import type { PathogenId } from './pathogens'
import { createStagePool } from './pool'
import { Stage } from './stage'

function canvas() {
  const c = document.createElement('canvas')
  c.setAttribute('aria-hidden', 'true')
  c.className = 'block size-full touch-none'
  return c
}

export const stages = createStagePool(() => new Stage(canvas()), 3)

/**
 * Build one stage ahead of time (WebGL context, lighting, shaders compiled by drawing a germ and the antibody
 * off screen), so even the first hover starts at once. Returns it to the pool afterwards.
 */
export async function warmUp(ids: PathogenId[]) {
  let s: Stage
  try {
    s = stages.acquire()
  } catch {
    return
  }
  try {
    await s.show(ids, true)
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  } catch {
    // Warm-up is best effort; the real view reports its own failures.
  } finally {
    stages.release(s)
  }
}
