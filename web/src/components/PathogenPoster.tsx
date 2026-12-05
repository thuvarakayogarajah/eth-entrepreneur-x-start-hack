import { posterUrl, type PathogenId } from '@/three/pathogens'
import { cn } from '@/lib/utils'

/** Still picture of a germ model. Decorative: the germ's name is always shown as text next to it. */
export function PathogenPoster({ id, className }: { id: PathogenId; className?: string }) {
  return <img src={posterUrl(id)} alt="" loading="lazy" decoding="async" draggable={false} className={cn('select-none object-contain', className)} />
}
