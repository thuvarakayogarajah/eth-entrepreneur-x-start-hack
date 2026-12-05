import { useEffect, useRef, type RefObject } from 'react'

import { useSound } from '@/lib/useSound'
import type { PathogenId } from '@/three/pathogens'
import { storyCues } from '@/three/protect'
import { Stage } from '@/three/stage'

/**
 * Live 3D view of germ models (three.js; loaded lazily). Fills its parent. Calls onFail when WebGL cannot start
 * or is lost, so the caller can show the still pictures instead.
 */
export default function GermCanvas({ ids, story, sounds = false, onFail, onReady, stageRef }: {
  ids: PathogenId[]
  /** Play the antibody animation (only for germs in PROTECT_STORY). */
  story: boolean
  /** Antibody notes; off on the counter screen, where hovering would make them noisy. */
  sounds?: boolean
  onFail: () => void
  /** The models are loaded and on screen. */
  onReady?: () => void
  stageRef?: RefObject<Stage | null>
}) {
  const host = useRef<HTMLDivElement>(null)
  const sound = useSound()
  const latest = useRef({ sound, onFail, onReady, sounds })
  useEffect(() => {
    latest.current = { sound, onFail, onReady, sounds }
  })
  const key = ids.join(',')

  useEffect(() => {
    if (!host.current) return
    // A fresh canvas per mount: dispose() releases the WebGL context, so a canvas is never reused
    // (React's development double-mount would otherwise start on a lost context).
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    canvas.className = 'block size-full touch-none'
    host.current.append(canvas)
    let s: Stage
    try {
      s = new Stage(canvas)
    } catch {
      canvas.remove()
      latest.current.onFail()
      return
    }
    if (stageRef) stageRef.current = s
    // Story sounds run on timers rather than scheduled in the audio clock: scheduled sources would count
    // against the player's voice limit and cut each other off. Close or replay cancels what is pending;
    // notes already sounding fade out by themselves (stopping everything would also cut "present"/"dismiss").
    let timers: number[] = []
    const cancel = () => {
      timers.forEach(clearTimeout)
      timers = []
    }
    s.onStoryStart = () => {
      cancel()
      if (latest.current.sounds)
        timers = storyCues().map(c => window.setTimeout(() => latest.current.sound.play(c.sound), c.at * 1000))
    }
    s.onContextLost = () => {
      cancel()
      latest.current.onFail()
    }
    s.show(key.split(',') as PathogenId[], story)
      .then(() => latest.current.onReady?.())
      .catch(() => latest.current.onFail())
    return () => {
      cancel()
      s.dispose()
      canvas.remove()
      if (stageRef) stageRef.current = null
    }
  }, [key, story, stageRef])

  return <div ref={host} className="size-full" />
}
