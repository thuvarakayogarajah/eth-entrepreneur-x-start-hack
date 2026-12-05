import { useEffect, useRef, useState } from 'react'
import { RotateCcwIcon, XIcon } from 'lucide-react'

import { PathogenPoster } from '@/components/PathogenPoster'
import { Button } from '@/components/ui/button'
import { useMessages } from '@/lib/messages'
import { hasWebGL, prefersReducedMotion, shouldAnimate } from '@/three/canAnimate'
import { PROTECT_STORY, type PathogenId } from '@/three/pathogens'
import { Stage } from '@/three/stage'

/**
 * Germ models for one vaccine, animated, or as still pictures with reduced motion / without WebGL.
 * Loaded lazily, so three.js is only downloaded when someone opens it.
 */
export default function PathogenStage({ ids, lang, onClose }: { ids: PathogenId[]; lang: string; onClose: () => void }) {
  const { t } = useMessages(lang)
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
    s.onContextLost = () => setLive(false)
    s.show(key.split(',') as PathogenId[], story).catch(() => setLive(false))
    return () => {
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
        <Button size="lg" onClick={onClose}>
          <XIcon aria-hidden />
          {t('pathogen3d.close')}
        </Button>
      </figcaption>
    </figure>
  )
}
