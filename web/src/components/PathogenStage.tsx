import { useRef, useState } from 'react'
import { RotateCcwIcon, XIcon } from 'lucide-react'

import GermCanvas from '@/components/GermCanvas'
import { PathogenPoster } from '@/components/PathogenPoster'
import { Button } from '@/components/ui/button'
import { useMessages } from '@/lib/messages'
import { canAnimateNow } from '@/three/canAnimate'
import { PROTECT_STORY, type PathogenId } from '@/three/pathogens'
import type { Stage } from '@/three/stage'

/**
 * Germ models for one vaccine, animated, or as still pictures with reduced motion / without WebGL.
 * Loaded lazily, so three.js is only downloaded when someone opens it.
 */
export default function PathogenStage({ ids, lang, onClose }: { ids: PathogenId[]; lang: string; onClose: () => void }) {
  const { t } = useMessages(lang)
  const stage = useRef<Stage | null>(null)
  // Decided once, before any WebGL context exists.
  const [live, setLive] = useState(canAnimateNow)
  const story = live && ids.every(id => PROTECT_STORY.has(id))
  const names = ids.map(id => t(`pathogen.${id}`)).join(' · ')

  return (
    <figure className="flex h-full flex-col">
      {live ? (
        <div className="min-h-0 w-full flex-1">
          <GermCanvas ids={ids} story={story} sounds stageRef={stage} onFail={() => setLive(false)} />
        </div>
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
