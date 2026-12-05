// Whether to render live 3D or the static posters.

type CanvasLike = { getContext(kind: string): unknown }

type ProbeContext = { getExtension?(name: string): { loseContext(): void } | null }

/**
 * True if this browser can create a WebGL context. The probe's context is released at once: browsers allow
 * only a few live contexts, and the stage needs its own.
 */
export function hasWebGL(make: () => CanvasLike = () => document.createElement('canvas')): boolean {
  try {
    const c = make()
    const ctx = (c.getContext('webgl2') ?? c.getContext('webgl')) as ProbeContext | null
    ctx?.getExtension?.('WEBGL_lose_context')?.loseContext()
    return !!ctx
  } catch {
    return false
  }
}

export function shouldAnimate(o: { reducedMotion: boolean; webgl: boolean }): boolean {
  return o.webgl && !o.reducedMotion
}

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

let webgl: boolean | undefined
/** Live 3D allowed right now? The WebGL probe runs once per session; reduced motion is read each time. */
export const canAnimateNow = () => shouldAnimate({ reducedMotion: prefersReducedMotion(), webgl: (webgl ??= hasWebGL()) })
