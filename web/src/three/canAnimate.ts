// Whether to render live 3D or the static posters.

type CanvasLike = { getContext(kind: string): unknown }

/** True if this browser can create a WebGL context. The probe canvas is thrown away. */
export function hasWebGL(make: () => CanvasLike = () => document.createElement('canvas')): boolean {
  try {
    const c = make()
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'))
  } catch {
    return false
  }
}

export function shouldAnimate(o: { reducedMotion: boolean; webgl: boolean }): boolean {
  return o.webgl && !o.reducedMotion
}

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
