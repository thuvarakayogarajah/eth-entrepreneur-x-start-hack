import { useEffect, useRef, useState } from 'react'
import { RotateCcwIcon, XIcon } from 'lucide-react'

import { PathogenPoster } from '@/components/PathogenPoster'
import { Button } from '@/components/ui/button'
import { useSound } from '@/lib/useSound'
import { useMessages } from '@/lib/messages'
import { hasWebGL, prefersReducedMotion, shouldAnimate } from '@/three/canAnimate'
import { PROTECT_STORY, type PathogenId } from '@/three/pathogens'
import { storyCues } from '@/three/protect'
import { Stage } from '@/three/stage'

/**
 * Germ models for one vaccine, animated, or as still pictures with reduced motion / without WebGL.
 * Loaded lazily, so three.js is only downloaded when someone opens it.
 */
export default function PathogenStage({ ids, lang, onClose }: { ids: PathogenId[]; lang: string; onClose: () => void }) {
  const { t } = useMessages(lang)
  const sound = useSound()
  const soundRef = useRef(sound)
  useEffect(() => {
    soundRef.current = sound
  })
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  // Decided once, before any WebGL context exists.
  const [live, setLive] = useState(() => shouldAnimate({ reducedMotion: prefersReducedMotion(), webgl: hasWebGL() }))
  const story = live && ids.every(id => PROTECT_STORY.has(id))
  const key = ids.join(',')

  useEffect(() => {
    if (!live || !host.current) return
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
      setLive(false)
      return
    }
    stage.current = s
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
      timers = storyCues().map(c => window.setTimeout(() => soundRef.current.play(c.sound), c.at * 1000))
    }
    s.onContextLost = () => {
      cancel()
      setLive(false)
    }
    s.show(key.split(',') as PathogenId[], story).catch(() => setLive(false))
    return () => {
      cancel()
      s.dispose()
      canvas.remove()
      stage.current = null
    }
  }, [live, key, story])

  const names = ids.map(id => t(`pathogen.${id}`)).join(' · ')

  return (
    <figure className="flex h-full flex-col">
      {live ? (
        <div ref={host} className="min-h-0 w-full flex-1" />
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center gap-4">
          {ids.map(id => (
            <PathogenPoster key={id} id={id} className="h-full max-h-[min(60vh,28rem)] min-w-0 flex-1" />
          ))}
        </div>
      )}
      <figcaption className="mt-4 flex flex-wrap items-end gap-4">
        <div className="mr-auto">
          <p className="text-2xl font-bold">{names}</p>
          <p className="mt-1 text-lg text-muted-foreground italic">{t('pathogen3d.caption')}</p>
        </div>
        {story && (
          <Button variant="outline" size="lg" onClick={() => stage.current?.replay()}>
            <RotateCcwIcon aria-hidden />
            {t('pathogen3d.replay')}
          </Button>
        )}
        {/* Focus moves into the 3D view when it opens (it covers the page); Escape or Close returns it. */}
        <Button size="lg" autoFocus onClick={onClose}>
          <XIcon aria-hidden />
          {t('pathogen3d.close')}
        </Button>
      </figcaption>
    </figure>
  )
}
