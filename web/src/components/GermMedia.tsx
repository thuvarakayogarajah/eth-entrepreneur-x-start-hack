import { lazy, Suspense, useState } from 'react'

import { PathogenPoster } from '@/components/PathogenPoster'
import { cn } from '@/lib/utils'
import { canAnimateNow } from '@/three/canAnimate'
import { PROTECT_STORY, type PathogenId } from '@/three/pathogens'

// three.js is only downloaded the first time a card goes live.
const GermCanvas = lazy(() => import('@/components/GermCanvas'))

/**
 * Germ pictures for a vaccine card. With `live`, the still pictures turn into the 3D view (antibody animation
 * where it fits); with reduced motion or without WebGL they stay still.
 */
export function GermMedia({ ids, live, className }: { ids: PathogenId[]; live: boolean; className?: string }) {
  const [can, setCan] = useState(canAnimateNow)
  const [ready, setReady] = useState(false)
  const on = live && can
  // Show the stills again as soon as the 3D view goes away, until the next one has drawn.
  const [wasOn, setWasOn] = useState(on)
  if (on !== wasOn) {
    setWasOn(on)
    if (!on) setReady(false)
  }
  const story = ids.every(id => PROTECT_STORY.has(id))

  return (
    <div aria-hidden className={cn('relative overflow-hidden', className)}>
      <div className={cn('flex size-full items-center justify-center gap-1 p-2 transition-opacity duration-150', on && ready && 'opacity-0')}>
        {ids.map(id => (
          <PathogenPoster key={id} id={id} className="h-full min-w-0 flex-1" />
        ))}
      </div>
      {on && (
        <div className="absolute inset-0">
          <Suspense fallback={null}>
            <GermCanvas ids={ids} story={story} onReady={() => setReady(true)} onFail={() => setCan(false)} />
          </Suspense>
        </div>
      )}
    </div>
  )
}
