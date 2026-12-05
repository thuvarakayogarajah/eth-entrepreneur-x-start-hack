import { useEffect, useRef } from 'react'

import { cn } from '@/lib/utils'

// Animated SVGs in public/brand. Each is loaded in an <object> so it is its own document: the logo's
// ids and CSS stay isolated from the app, and the page can still reach in to start or stop the loop.
const INTRO_URL = `${import.meta.env.BASE_URL}brand/helvaxtia-intro.svg`
const MARK_URL = `${import.meta.env.BASE_URL}brand/helvaxtia-mark.svg`

/** Emblem with the intro animation (the brand name is HTML text next to it). It plays every time it mounts (start screen). */
export function BrandIntro({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn('block overflow-hidden bg-white', className)}>
      <object data={INTRO_URL} type="image/svg+xml" tabIndex={-1} className="pointer-events-none block size-full" />
    </span>
  )
}

/**
 * Emblem for the header. While `playing`, it runs the idle loop (syringe lifts, drop falls, pill rocks).
 * When `playing` turns off, the current cycle finishes so it settles back into its rest pose instead of jumping.
 */
export function BrandMark({ playing, className }: { playing: boolean; className?: string }) {
  const ref = useRef<HTMLObjectElement>(null)
  const playingRef = useRef(playing)

  useEffect(() => {
    playingRef.current = playing
    if (playing) ref.current?.contentDocument?.documentElement.classList.add('play')
  }, [playing])

  const onLoad = () => {
    const doc = ref.current?.contentDocument
    if (!doc) return
    // Every animation in the loop is back at its rest pose when the arm finishes a cycle.
    doc.addEventListener('animationiteration', e => {
      if (!playingRef.current && (e.target as Element).id === 'arm') doc.documentElement.classList.remove('play')
    })
    if (playingRef.current) doc.documentElement.classList.add('play')
  }

  return (
    <span aria-hidden className={cn('block overflow-hidden bg-white', className)}>
      <object ref={ref} data={MARK_URL} type="image/svg+xml" tabIndex={-1} onLoad={onLoad} className="pointer-events-none block size-full" />
    </span>
  )
}
